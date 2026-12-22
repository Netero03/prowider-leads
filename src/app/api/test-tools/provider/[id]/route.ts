import { z } from "zod";
import { bumpDashboardVersion } from "@/lib/distributor";
import { prisma } from "@/lib/prisma";
import { requireAdmin, unauthorizedResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

const providerUpdateSchema = z.object({ isActive: z.boolean() });

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!(await requireAdmin(request))) {
    return unauthorizedResponse();
  }

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id < 1 || id > 8) {
    return Response.json({ error: "Invalid provider id." }, { status: 400 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = providerUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return Response.json(
      { error: "isActive must be a boolean." },
      { status: 400 },
    );
  }

  try {
    const provider = await prisma.$transaction(async (tx) => {
      const current = await tx.provider.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!current) {
        return null;
      }

      const updated = await tx.provider.update({
        where: { id },
        data: { isActive: parsed.data.isActive },
        select: {
          id: true,
          name: true,
          isActive: true,
          monthlyQuota: true,
          quotaUsed: true,
        },
      });
      await bumpDashboardVersion(tx);
      return updated;
    });

    if (!provider) {
      return Response.json({ error: "Provider not found." }, { status: 404 });
    }

    return Response.json({ provider });
  } catch (error) {
    console.error(`Unable to update provider ${id}:`, error);
    return Response.json(
      { error: "Unable to update provider." },
      { status: 500 },
    );
  }
}
