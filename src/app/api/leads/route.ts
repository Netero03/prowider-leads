import { LeadStatus } from "@/generated/prisma/enums";
import { createAndDistributeLead } from "@/lib/distributor";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const leadStatuses = new Set<string>(Object.values(LeadStatus));

export async function POST(request: Request): Promise<Response> {
  let input: unknown;

  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  try {
    const result = await createAndDistributeLead(input);

    if (result.kind === "INVALID") {
      return Response.json(
        { error: "Lead validation failed.", issues: result.errors },
        { status: result.status },
      );
    }

    if (result.kind === "DUPLICATE") {
      return Response.json(
        { error: "A lead already exists for this mobile and service." },
        { status: result.status },
      );
    }

    return Response.json(result, { status: result.httpStatus });
  } catch (error) {
    console.error("Unable to create and distribute lead:", error);
    return Response.json(
      { error: "Unable to create the lead." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  const searchParams = new URL(request.url).searchParams;
  const statusParam = searchParams.get("status");
  if (statusParam && !leadStatuses.has(statusParam)) {
    return Response.json({ error: "Invalid lead status." }, { status: 400 });
  }

  const limitParam = searchParams.get("limit");
  const parsedLimit = limitParam === null ? 50 : Number(limitParam);
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
    return Response.json(
      { error: "Limit must be a positive integer." },
      { status: 400 },
    );
  }
  const take = Math.min(parsedLimit, 100);

  try {
    const leads = await prisma.lead.findMany({
      where: statusParam ? { status: statusParam as LeadStatus } : undefined,
      orderBy: { createdAt: "desc" },
      take,
      include: {
        service: { select: { id: true, name: true, code: true } },
        assignments: {
          orderBy: { assignedAt: "asc" },
          include: {
            provider: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });

    return Response.json({ leads });
  } catch (error) {
    console.error("Unable to retrieve leads:", error);
    return Response.json(
      { error: "Unable to retrieve leads." },
      { status: 500 },
    );
  }
}
