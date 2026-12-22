import type { Prisma } from "@/generated/prisma/client";
import { LeadStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function parseInteger(
  value: string | null,
  fallback: number,
  name: string,
): number {
  if (value === null) {
    return fallback;
  }

  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be a positive integer.`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

function parseProviderPages(value: string | null): Map<number, number> {
  const providerPages = new Map<number, number>();
  if (!value) {
    return providerPages;
  }

  for (const entry of value.split(",")) {
    const [providerIdValue, pageValue, ...extra] = entry.split(":");
    const providerId = Number(providerIdValue);
    const providerPage = Number(pageValue);

    if (
      extra.length > 0 ||
      !/^\d+$/.test(providerIdValue) ||
      !/^\d+$/.test(pageValue) ||
      !Number.isSafeInteger(providerId) ||
      providerId < 1 ||
      providerId > 8 ||
      !Number.isSafeInteger(providerPage) ||
      providerPage < 1
    ) {
      throw new Error("providerPages must contain providerId:page pairs.");
    }

    providerPages.set(providerId, providerPage);
  }

  return providerPages;
}

export async function GET(request: Request): Promise<Response> {
  const searchParams = new URL(request.url).searchParams;
  const search = searchParams.get("search")?.trim() ?? "";
  let page: number;
  let pageSize: number;
  let serviceId: number | undefined;
  let providerPages: Map<number, number>;

  try {
    page = parseInteger(searchParams.get("page"), 1, "page");
    pageSize = Math.min(
      parseInteger(searchParams.get("pageSize"), 5, "pageSize"),
      100,
    );

    const serviceIdParam = searchParams.get("serviceId");
    if (serviceIdParam !== null) {
      serviceId = parseInteger(serviceIdParam, 0, "serviceId");
      if (serviceId < 1 || serviceId > 3) {
        throw new Error("serviceId must be between 1 and 3.");
      }
    }
    providerPages = parseProviderPages(searchParams.get("providerPages"));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid query parameters." },
      { status: 400 },
    );
  }

  try {
    const [systemState, services, pendingLeadsCount, providers] =
      await Promise.all([
        prisma.systemState.findUnique({ where: { id: 1 } }),
        prisma.service.findMany({ orderBy: { id: "asc" } }),
        prisma.lead.count({
          where: { status: LeadStatus.PENDING_ALLOCATION },
        }),
        prisma.provider.findMany({
          orderBy: { id: "asc" },
          include: {
            providerServices: {
              orderBy: [{ serviceId: "asc" }, { rotationOrder: "asc" }],
              include: {
                service: {
                  select: { id: true, code: true, name: true },
                },
              },
            },
            _count: { select: { assignments: true } },
          },
        }),
      ]);

    if (!systemState) {
      throw new Error("SystemState id=1 is missing.");
    }

    const leadFilter: Prisma.LeadWhereInput = {};
    if (serviceId !== undefined) {
      leadFilter.serviceId = serviceId;
    }
    if (search) {
      leadFilter.OR = [
        { customerName: { contains: search, mode: "insensitive" } },
        { mobile: { contains: search, mode: "insensitive" } },
        { city: { contains: search, mode: "insensitive" } },
      ];
    }

    const providerDashboards = await Promise.all(
      providers.map(async (provider) => {
        const providerPage = providerPages.get(provider.id) ?? page;
        const where: Prisma.LeadAssignmentWhereInput = {
          providerId: provider.id,
          lead: leadFilter,
        };
        const [assignments, total] = await Promise.all([
          prisma.leadAssignment.findMany({
            where,
            orderBy: [{ assignedAt: "desc" }, { id: "desc" }],
            skip: (providerPage - 1) * pageSize,
            take: pageSize,
            select: {
              assignedAt: true,
              isMandatory: true,
              lead: {
                select: {
                  customerName: true,
                  mobile: true,
                  city: true,
                  serviceId: true,
                  description: true,
                  service: { select: { name: true } },
                },
              },
            },
          }),
          prisma.leadAssignment.count({ where }),
        ]);

        return {
          id: provider.id,
          name: provider.name,
          email: provider.email,
          isActive: provider.isActive,
          subscriptionStatus: provider.subscriptionStatus,
          monthlyQuota: provider.monthlyQuota,
          quotaUsed: provider.quotaUsed,
          remainingQuota: Math.max(provider.monthlyQuota - provider.quotaUsed, 0),
          totalLeadsReceived: provider._count.assignments,
          servicesOffered: provider.providerServices.map((providerService) => ({
            ...providerService.service,
            isMandatory: providerService.isMandatory,
            rotationOrder: providerService.rotationOrder,
          })),
          leads: assignments.map((assignment) => ({
            customerName: assignment.lead.customerName,
            mobile: assignment.lead.mobile,
            city: assignment.lead.city,
            serviceName: assignment.lead.service.name,
            serviceId: assignment.lead.serviceId,
            description: assignment.lead.description,
            receivedAt: assignment.assignedAt,
            isMandatory: assignment.isMandatory,
          })),
          pagination: {
            page: providerPage,
            pageSize,
            total,
            totalPages: Math.ceil(total / pageSize),
          },
        };
      }),
    );

    return Response.json({
      dashboardVersion: systemState.dashboardVersion,
      pendingLeadsCount,
      systemState,
      services,
      providers: providerDashboards,
      pagination: { page, pageSize },
    });
  } catch (error) {
    console.error("Unable to retrieve dashboard:", error);
    return Response.json(
      { error: "Unable to retrieve dashboard." },
      { status: 500 },
    );
  }
}
