import { z } from "zod";
import { bumpDashboardVersion } from "@/lib/distributor";
import { prisma } from "@/lib/prisma";
import { requireAdmin, unauthorizedResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

const settingsSchema = z.object({
  simulateNotificationFailure: z.boolean(),
});

export async function PATCH(request: Request): Promise<Response> {
  if (!(await requireAdmin(request))) {
    return unauthorizedResponse();
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return Response.json(
      { error: "simulateNotificationFailure must be a boolean." },
      { status: 400 },
    );
  }

  try {
    const systemState = await prisma.$transaction(async (tx) => {
      await tx.systemState.upsert({
        where: { id: 1 },
        create: {
          id: 1,
          simulateNotificationFailure:
            parsed.data.simulateNotificationFailure,
        },
        update: {
          simulateNotificationFailure:
            parsed.data.simulateNotificationFailure,
        },
      });
      await bumpDashboardVersion(tx);

      return tx.systemState.findUnique({ where: { id: 1 } });
    });

    if (!systemState) {
      throw new Error("SystemState id=1 is missing after update.");
    }

    return Response.json({ systemState });
  } catch (error) {
    console.error("Unable to update test-tools settings:", error);
    return Response.json(
      { error: "Unable to update test-tools settings." },
      { status: 500 },
    );
  }
}
