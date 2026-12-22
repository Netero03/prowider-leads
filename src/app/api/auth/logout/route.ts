import { SESSION_COOKIE_NAME } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return Response.json(
    { authenticated: false },
    {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`,
      },
    },
  );
}
