import type { Prisma } from "@/generated/prisma/client";
import {
  PaymentStatus,
  WebhookEventStatus,
} from "@/generated/prisma/enums";
import { bumpDashboardVersion } from "@/lib/distributor";
import { prisma } from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/security";
import { webhookSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type WebhookResponse = {
  status: number;
  body: Record<string, unknown>;
};

type LockedPayment = {
  id: string;
  providerId: number;
  status: PaymentStatus;
};

function isJsonValue(value: unknown): value is Prisma.InputJsonValue | null {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }

  if (typeof value === "object") {
    return Object.values(value).every(isJsonValue);
  }

  return false;
}

function safeJsonOrRaw(rawBody: string): Prisma.InputJsonValue {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (parsed !== null && isJsonValue(parsed)) {
      return parsed;
    }
  } catch {
    return { raw: rawBody };
  }

  return { raw: rawBody };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const signature = request.headers.get("x-webhook-signature");

  if (!verifyWebhookSignature(rawBody, signature)) {
    try {
      await prisma.paymentEvent.create({
        data: {
          eventId: `invalid_${crypto.randomUUID()}`,
          paymentId: null,
          eventType: "unknown",
          status: WebhookEventStatus.INVALID_SIGNATURE,
          signatureValid: false,
          payload: safeJsonOrRaw(rawBody),
          errorMessage: "Invalid or missing HMAC-SHA256 signature",
        },
      });
    } catch (error) {
      console.error("Unable to record invalid payment webhook:", error);
      return Response.json(
        { error: "Unable to record invalid webhook signature." },
        { status: 500 },
      );
    }

    return Response.json(
      { error: "Invalid webhook signature" },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Webhook body must be valid JSON." }, { status: 400 });
  }

  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Webhook validation failed.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const outcome = await prisma.$transaction(
      async (tx): Promise<WebhookResponse> => {
        const existingEvent = await tx.paymentEvent.findUnique({
          where: { eventId: parsed.data.eventId },
          select: { id: true },
        });

        if (existingEvent) {
          return {
            status: 200,
            body: {
              duplicate: true,
              message: "Duplicate webhook event ignored — quota not reset again",
            },
          };
        }

        const event = await tx.paymentEvent.create({
          data: {
            eventId: parsed.data.eventId,
            paymentId: parsed.data.paymentId ?? null,
            eventType: parsed.data.eventType,
            status: WebhookEventStatus.PROCESSED,
            signatureValid: true,
            payload: safeJsonOrRaw(rawBody),
          },
        });

        let targetPayment = parsed.data.paymentId
          ? await tx.payment.findUnique({
              where: { id: parsed.data.paymentId },
              select: { id: true },
            })
          : null;

        if (!targetPayment && parsed.data.gatewayRef) {
          targetPayment = await tx.payment.findUnique({
            where: { gatewayRef: parsed.data.gatewayRef },
            select: { id: true },
          });
        }

        if (
          !targetPayment &&
          !parsed.data.paymentId &&
          !parsed.data.gatewayRef &&
          parsed.data.providerId !== undefined
        ) {
          targetPayment = await tx.payment.findFirst({
            where: {
              providerId: parsed.data.providerId,
              status: PaymentStatus.PENDING,
            },
            orderBy: { createdAt: "desc" },
            select: { id: true },
          });
        }

        if (!targetPayment) {
          await tx.paymentEvent.update({
            where: { id: event.id },
            data: {
              status: WebhookEventStatus.FAILED_PAYMENT,
              errorMessage: "No matching payment was found.",
              processedAt: new Date(),
            },
          });
          return {
            status: 404,
            body: { error: "No matching payment was found." },
          };
        }

        const lockedPayments = await tx.$queryRaw<LockedPayment[]>`
          SELECT id, "providerId", status
          FROM "Payment"
          WHERE id = ${targetPayment.id}
          FOR UPDATE
        `;
        const payment = lockedPayments[0];
        if (!payment) {
          throw new Error(`Payment ${targetPayment.id} disappeared.`);
        }

        await tx.paymentEvent.update({
          where: { id: event.id },
          data: { paymentId: payment.id },
        });

        if (parsed.data.eventType === "payment.failed") {
          if (payment.status === PaymentStatus.PENDING) {
            await tx.payment.update({
              where: { id: payment.id },
              data: { status: PaymentStatus.FAILED },
            });
          }

          await tx.paymentEvent.update({
            where: { id: event.id },
            data: {
              status: WebhookEventStatus.FAILED_PAYMENT,
              processedAt: new Date(),
            },
          });
          await bumpDashboardVersion(tx);

          return {
            status: 200,
            body: {
              success: true,
              duplicate: false,
              providerId: payment.providerId,
              paymentId: payment.id,
              status: PaymentStatus.FAILED,
            },
          };
        }

        const lockedProviders = await tx.$queryRaw<{ id: number }[]>`
          SELECT id
          FROM "Provider"
          WHERE id = ${payment.providerId}
          FOR UPDATE
        `;
        if (lockedProviders.length !== 1) {
          throw new Error(`Provider ${payment.providerId} was not found.`);
        }

        if (payment.status === PaymentStatus.SUCCEEDED) {
          await tx.paymentEvent.update({
            where: { id: event.id },
            data: {
              status: WebhookEventStatus.DUPLICATE,
              errorMessage: "Payment already settled.",
              processedAt: new Date(),
            },
          });

          return {
            status: 200,
            body: { duplicate: true, message: "Payment already settled" },
          };
        }

        await tx.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.SUCCEEDED },
        });
        await tx.provider.update({
          where: { id: payment.providerId },
          data: {
            subscriptionStatus: "ACTIVE",
            monthlyQuota: 10,
            quotaUsed: 0,
            cycleStartedAt: new Date(),
          },
        });
        await tx.paymentEvent.update({
          where: { id: event.id },
          data: {
            status: WebhookEventStatus.PROCESSED,
            processedAt: new Date(),
          },
        });
        await bumpDashboardVersion(tx);

        return {
          status: 200,
          body: {
            success: true,
            duplicate: false,
            providerId: payment.providerId,
            newRemainingQuota: 10,
            paymentId: payment.id,
          },
        };
      },
      { timeout: 15_000, maxWait: 10_000 },
    );

    return Response.json(outcome.body, { status: outcome.status });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return Response.json(
        {
          duplicate: true,
          message: "Concurrent duplicate webhook rejected",
        },
        { status: 200 },
      );
    }

    console.error("Unable to process payment webhook:", error);
    return Response.json(
      { error: "Unable to process payment webhook." },
      { status: 500 },
    );
  }
}
