import type { Prisma } from "@/generated/prisma/client";
import { LeadStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  sendLeadNotifications,
  type LeadNotificationInput,
  type NotificationResult,
} from "@/lib/notifications";
import { createLeadSchema } from "@/lib/validation";

type PendingAllocation = {
  status: typeof LeadStatus.PENDING_ALLOCATION;
  pendingReason: string;
  assignments: [];
};

export type AllocatedAssignment = LeadNotificationInput & {
  isMandatory: boolean;
};

type SuccessfulAllocation = {
  status: typeof LeadStatus.ALLOCATED;
  alreadyAllocated: boolean;
  assignments: AllocatedAssignment[];
  serviceName: string;
};

export type AllocationResult = PendingAllocation | SuccessfulAllocation;

type ProviderRow = {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  monthlyQuota: number;
  quotaUsed: number;
};

type LeadRow = {
  id: number;
  serviceId: number;
  status: LeadStatus;
  customerName: string;
};

type ServiceRow = {
  id: number;
  name: string;
  requiredMandatoryCount: number;
  requiredRotatingCount: number;
  rotationCursor: number;
};

export async function bumpDashboardVersion(
  tx: Prisma.TransactionClient,
): Promise<number> {
  const state = await tx.systemState.upsert({
    where: { id: 1 },
    create: { id: 1 },
    update: { dashboardVersion: { increment: 1 } },
  });

  return state.dashboardVersion;
}

export async function allocateLeadInTransaction(
  leadId: number,
): Promise<AllocationResult> {
  return prisma.$transaction(
    async (tx) => {
      const leads = await tx.$queryRaw<LeadRow[]>`
        SELECT id, "serviceId", status, "customerName"
        FROM "Lead"
        WHERE id = ${leadId}
        FOR UPDATE
      `;
      const lead = leads[0];
      if (!lead) {
        throw new Error(`Lead ${leadId} was not found.`);
      }

      if (lead.status === LeadStatus.ALLOCATED) {
        const existing = await tx.lead.findUnique({
          where: { id: leadId },
          include: {
            service: { select: { name: true } },
            assignments: {
              orderBy: { assignedAt: "asc" },
              include: {
                provider: { select: { id: true, name: true, email: true } },
              },
            },
          },
        });
        if (!existing) {
          throw new Error(`Lead ${leadId} disappeared during allocation.`);
        }

        return {
          status: LeadStatus.ALLOCATED,
          alreadyAllocated: true,
          serviceName: existing.service.name,
          assignments: existing.assignments.map((assignment) => ({
            assignmentId: assignment.id,
            leadId: assignment.leadId,
            providerId: assignment.provider.id,
            providerEmail: assignment.provider.email,
            providerName: assignment.provider.name,
            customerName: existing.customerName,
            serviceName: existing.service.name,
            isMandatory: assignment.isMandatory,
          })),
        };
      }

      const services = await tx.$queryRaw<ServiceRow[]>`
        SELECT id, name, "requiredMandatoryCount", "requiredRotatingCount", "rotationCursor"
        FROM "Service"
        WHERE id = ${lead.serviceId}
        FOR UPDATE
      `;
      const service = services[0];
      if (!service) {
        throw new Error(`Service ${lead.serviceId} was not found.`);
      }

      const serviceProviders = await tx.providerService.findMany({
        where: { serviceId: service.id },
        orderBy: [{ rotationOrder: "asc" }, { providerId: "asc" }],
      });
      const candidateIds = [
        ...new Set(serviceProviders.map(({ providerId }) => providerId)),
      ].sort((a, b) => a - b);
      const providers =
        candidateIds.length === 0
          ? []
          : await tx.$queryRaw<ProviderRow[]>`
              SELECT id, name, email, "isActive", "monthlyQuota", "quotaUsed"
              FROM "Provider"
              WHERE id = ANY(${candidateIds}::int[])
              ORDER BY id ASC
              FOR UPDATE
            `;
      const providersById = new Map(
        providers.map((provider) => [provider.id, provider]),
      );
      const mandatoryProviders = serviceProviders.filter(
        ({ isMandatory }) => isMandatory,
      );

      const markPending = async (
        pendingReason: string,
      ): Promise<PendingAllocation> => {
        await tx.lead.update({
          where: { id: leadId },
          data: {
            status: LeadStatus.PENDING_ALLOCATION,
            pendingReason,
            allocatedAt: null,
          },
        });
        await bumpDashboardVersion(tx);

        return {
          status: LeadStatus.PENDING_ALLOCATION,
          pendingReason,
          assignments: [],
        };
      };

      if (mandatoryProviders.length !== service.requiredMandatoryCount) {
        return markPending(
          `Service ${service.name} has ${mandatoryProviders.length} mandatory providers configured; expected ${service.requiredMandatoryCount}`,
        );
      }

      for (const assignment of mandatoryProviders) {
        const provider = providersById.get(assignment.providerId);
        if (!provider) {
          return markPending(
            `Mandatory provider #${assignment.providerId} is missing`,
          );
        }
        if (!provider.isActive) {
          return markPending(
            `Mandatory provider ${provider.name} is inactive`,
          );
        }
        if (provider.quotaUsed >= provider.monthlyQuota) {
          return markPending(
            `Mandatory provider ${provider.name} exhausted monthly quota (${provider.quotaUsed}/${provider.monthlyQuota})`,
          );
        }
      }

      const rotatingProviders = serviceProviders.filter(
        ({ isMandatory }) => !isMandatory,
      );
      let selectedRotating: typeof rotatingProviders = [];
      let lastPickedIndex = -1;

      if (
        service.requiredRotatingCount > 0 &&
        rotatingProviders.length > 0
      ) {
        const startIndex =
          ((service.rotationCursor % rotatingProviders.length) +
            rotatingProviders.length) %
          rotatingProviders.length;

        for (
          let offset = 0;
          offset < rotatingProviders.length &&
          selectedRotating.length < service.requiredRotatingCount;
          offset += 1
        ) {
          const index = (startIndex + offset) % rotatingProviders.length;
          const candidate = rotatingProviders[index];
          const provider = providersById.get(candidate.providerId);

          if (provider?.isActive && provider.quotaUsed < provider.monthlyQuota) {
            selectedRotating = [...selectedRotating, candidate];
            lastPickedIndex = index;
          }
        }
      }

      if (selectedRotating.length < service.requiredRotatingCount) {
        return markPending(
          `Only ${selectedRotating.length} of ${service.requiredRotatingCount} required rotating providers available for ${service.name}`,
        );
      }

      const selectedAll = [
        ...mandatoryProviders,
        ...selectedRotating,
      ];
      const selectedIds = selectedAll.map(({ providerId }) => providerId);
      if (
        selectedAll.length !== 3 ||
        new Set(selectedIds).size !== selectedIds.length
      ) {
        throw new Error(
          `Service ${service.name} must allocate exactly three distinct providers.`,
        );
      }

      for (const assignment of selectedAll) {
        const provider = providersById.get(assignment.providerId);
        if (!provider) {
          throw new Error(
            `Selected provider ${assignment.providerId} was not locked.`,
          );
        }

        const affected = await tx.$executeRaw`
          UPDATE "Provider"
          SET "quotaUsed" = "quotaUsed" + 1, "updatedAt" = NOW()
          WHERE id = ${provider.id}
            AND "isActive" = true
            AND "quotaUsed" < "monthlyQuota"
        `;

        if (affected !== 1) {
          throw new Error(
            `Provider ${provider.id} quota changed during allocation.`,
          );
        }
      }

      const assignments: AllocatedAssignment[] = [];
      for (const assignment of selectedAll) {
        const provider = providersById.get(assignment.providerId);
        if (!provider) {
          throw new Error(
            `Selected provider ${assignment.providerId} was not locked.`,
          );
        }

        const created = await tx.leadAssignment.create({
          data: {
            leadId,
            providerId: provider.id,
            isMandatory: assignment.isMandatory,
          },
        });

        assignments.push({
          assignmentId: created.id,
          leadId,
          providerId: provider.id,
          providerEmail: provider.email,
          providerName: provider.name,
          customerName: lead.customerName,
          serviceName: service.name,
          isMandatory: assignment.isMandatory,
        });
      }

      const newCursor =
        rotatingProviders.length > 0 && lastPickedIndex >= 0
          ? (lastPickedIndex + 1) % rotatingProviders.length
          : service.rotationCursor;

      await tx.service.update({
        where: { id: service.id },
        data: { rotationCursor: newCursor },
      });
      await tx.lead.update({
        where: { id: leadId },
        data: {
          status: LeadStatus.ALLOCATED,
          pendingReason: null,
          allocatedAt: new Date(),
        },
      });
      await bumpDashboardVersion(tx);

      return {
        status: LeadStatus.ALLOCATED,
        alreadyAllocated: false,
        assignments,
        serviceName: service.name,
      };
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
}

type CreateLeadResult =
  | { kind: "INVALID"; status: 400; errors: unknown }
  | { kind: "DUPLICATE"; status: 409 }
  | {
      kind: "CREATED";
      httpStatus: 201 | 202;
      lead: NonNullable<Awaited<ReturnType<typeof prisma.lead.findUnique>>>;
      allocation: AllocationResult;
      notifications: NotificationResult[];
    };

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export async function createAndDistributeLead(
  input: unknown,
): Promise<CreateLeadResult> {
  const parsed = createLeadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      kind: "INVALID",
      status: 400,
      errors: parsed.error.issues,
    };
  }

  let lead;
  try {
    lead = await prisma.lead.create({ data: parsed.data });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { kind: "DUPLICATE", status: 409 };
    }
    throw error;
  }

  const allocation = await allocateLeadInTransaction(lead.id);
  const notifications =
    allocation.status === LeadStatus.ALLOCATED
      ? await sendLeadNotifications(allocation.assignments)
      : [];
  const savedLead = await prisma.lead.findUnique({
    where: { id: lead.id },
  });
  if (!savedLead) {
    throw new Error(`Lead ${lead.id} was not found after allocation.`);
  }

  return {
    kind: "CREATED",
    httpStatus:
      allocation.status === LeadStatus.ALLOCATED ? 201 : 202,
    lead: savedLead,
    allocation,
    notifications,
  };
}
