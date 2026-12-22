import { LeadStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const [systemState, pendingLeadsCount] = await Promise.all([
      prisma.systemState.findUnique({
        where: { id: 1 },
        select: { dashboardVersion: true, updatedAt: true },
      }),
      prisma.lead.count({
        where: { status: LeadStatus.PENDING_ALLOCATION },
      }),
    ]);

    if (!systemState) {
      throw new Error("SystemState id=1 is missing.");
    }

    return Response.json({
      version: systemState.dashboardVersion,
      updatedAt: systemState.updatedAt,
      pendingLeadsCount,
    });
  } catch (error) {
    console.error("Unable to retrieve dashboard version:", error);
    return Response.json(
      { error: "Unable to retrieve dashboard version." },
      { status: 500 },
    );
  }
}
