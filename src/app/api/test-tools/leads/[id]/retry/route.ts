import { LeadStatus } from "@/generated/prisma/enums";
import { allocateLeadInTransaction } from "@/lib/distributor";
import { sendLeadNotifications } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { requireAdmin, unauthorizedResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!(await requireAdmin(request))) {
    return unauthorizedResponse();
  }

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id < 1) {
    return Response.json({ error: "Invalid lead id." }, { status: 400 });
  }

  try {
    const lead = await prisma.lead.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!lead) {
      return Response.json({ error: "Lead not found." }, { status: 404 });
    }
    if (lead.status !== LeadStatus.PENDING_ALLOCATION) {
      return Response.json(
        { error: "Only pending leads can be retried." },
        { status: 409 },
      );
    }

    const allocation = await allocateLeadInTransaction(id);
    const notifications =
      allocation.status === LeadStatus.ALLOCATED &&
      !allocation.alreadyAllocated
        ? await sendLeadNotifications(allocation.assignments)
        : [];
    const updatedLead = await prisma.lead.findUnique({
      where: { id },
      select: { id: true, status: true, pendingReason: true },
    });

    if (!updatedLead) {
      throw new Error(`Lead ${id} disappeared after retry.`);
    }

    return Response.json({
      lead: updatedLead,
      allocation,
      notifications,
    });
  } catch (error) {
    console.error("Unable to retry lead allocation:", error);
    return Response.json(
      { error: "Unable to retry lead allocation." },
      { status: 500 },
    );
  }
}
