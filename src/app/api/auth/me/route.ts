import { requireAdmin } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const admin = await requireAdmin(request);

  return Response.json(
    admin
      ? { authenticated: true, email: admin.email }
      : { authenticated: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
