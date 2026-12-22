import { LeadStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { requireAdmin, unauthorizedResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!(await requireAdmin(request))) {
    return unauthorizedResponse();
  }

  try {
    const [
      systemState,
      providers,
      pendingLeads,
      notifications,
      payments,
      paymentEvents,
    ] = await Promise.all([
      prisma.systemState.findUnique({ where: { id: 1 } }),
      prisma.provider.findMany({
        orderBy: { id: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          isActive: true,
          subscriptionStatus: true,
          monthlyQuota: true,
          quotaUsed: true,
          providerServices: {
            orderBy: [{ serviceId: "asc" }, { rotationOrder: "asc" }],
            select: {
              isMandatory: true,
              service: { select: { name: true } },
            },
          },
        },
      }),
      prisma.lead.findMany({
        where: { status: LeadStatus.PENDING_ALLOCATION },
        orderBy: { createdAt: "desc" },
        include: { service: { select: { id: true, name: true } } },
      }),
      prisma.notificationLog.findMany({
        orderBy: [{ status: "desc" }, { createdAt: "desc" }],
        take: 40,
      }),
      prisma.payment.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 20,
      }),
      prisma.paymentEvent.findMany({
        orderBy: [{ processedAt: "desc" }, { id: "desc" }],
        take: 30,
      }),
    ]);

    if (!systemState) {
      throw new Error("SystemState id=1 is missing.");
    }

    return Response.json({
      systemState,
      providers: providers.map(({ providerServices, ...provider }) => ({
        ...provider,
        servicesOffered: providerServices.map(({ service, isMandatory }) => ({
          name: service.name,
          isMandatory,
        })),
      })),
      pendingLeads,
      notifications,
      payments,
      paymentEvents,
    });
  } catch (error) {
    console.error("Unable to retrieve test-tools overview:", error);
    return Response.json(
      { error: "Unable to retrieve test-tools overview." },
      { status: 500 },
    );
  }
}
