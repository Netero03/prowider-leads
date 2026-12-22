import { z } from "zod";
import { retryNotification } from "@/lib/notifications";
import { requireAdmin, unauthorizedResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

const retrySchema = z.object({ forceSuccess: z.boolean().optional() });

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
    return Response.json(
      { error: "Invalid notification log id." },
      { status: 400 },
    );
  }

  let forceSuccess = false;
  const rawBody = await request.text();
  if (rawBody.trim()) {
    let input: unknown;
    try {
      input = JSON.parse(rawBody);
    } catch {
      return Response.json(
        { error: "Request body must be valid JSON." },
        { status: 400 },
      );
    }

    const parsed = retrySchema.safeParse(input);
    if (!parsed.success) {
      return Response.json(
        { error: "forceSuccess must be a boolean when provided." },
        { status: 400 },
      );
    }
    forceSuccess = parsed.data.forceSuccess ?? false;
  }

  try {
    const notification = await retryNotification(id, forceSuccess);
    return Response.json({ notification });
  } catch (error) {
    console.error(`Unable to retry notification ${id}:`, error);
    return Response.json(
      { error: "Unable to retry notification." },
      { status: 500 },
    );
  }
}
