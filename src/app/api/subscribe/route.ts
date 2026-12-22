import { randomBytes, randomUUID } from "node:crypto";
import { SubscriptionStatus, PaymentStatus } from "@/generated/prisma/enums";
import { bumpDashboardVersion } from "@/lib/distributor";
import { prisma } from "@/lib/prisma";
import { requireAdmin, unauthorizedResponse } from "@/lib/security";
import { subscribeSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await requireAdmin(request))) {
    return unauthorizedResponse();
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = subscribeSchema.safeParse(input);
  if (!parsed.success) {
    return Response.json(
      { error: "Subscription request validation failed.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const gatewayRef = `pay_${Date.now()}_${randomBytes(8).toString("hex")}`;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const provider = await tx.provider.findUnique({
        where: { id: parsed.data.providerId },
        select: { id: true },
      });

      if (!provider) {
        return null;
      }

      const payment = await tx.payment.create({
        data: {
          providerId: provider.id,
          amountInr: parsed.data.amountInr,
          status: PaymentStatus.PENDING,
          gatewayRef,
        },
      });

      await tx.provider.update({
        where: { id: provider.id },
        data: { subscriptionStatus: SubscriptionStatus.PENDING },
      });
      await bumpDashboardVersion(tx);

      return payment;
    });

    if (!result) {
      return Response.json({ error: "Provider not found." }, { status: 404 });
    }

    return Response.json(
      {
        paymentId: result.id,
        gatewayRef: result.gatewayRef,
        providerId: result.providerId,
        status: result.status,
        suggestedEventId: `evt_${randomUUID()}`,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Unable to create subscription payment:", error);
    return Response.json(
      { error: "Unable to create subscription payment." },
      { status: 500 },
    );
  }
}
