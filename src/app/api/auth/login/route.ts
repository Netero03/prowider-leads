import { createHash, timingSafeEqual } from "node:crypto";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/security";

export const dynamic = "force-dynamic";

function safelyMatches(value: string, expected: string): boolean {
  const valueHash = createHash("sha256").update(value).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(valueHash, expectedHash);
}

export async function POST(request: Request): Promise<Response> {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (
    typeof input !== "object" ||
    input === null ||
    !("email" in input) ||
    typeof input.email !== "string" ||
    !("password" in input) ||
    typeof input.password !== "string"
  ) {
    return Response.json(
      { error: "Email and password are required." },
      { status: 400 },
    );
  }

  const expectedEmail = process.env.ADMIN_EMAIL;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedEmail || !expectedPassword) {
    console.error("Admin login is not configured.");
    return Response.json(
      { error: "Admin login is not configured." },
      { status: 500 },
    );
  }

  const emailMatches = safelyMatches(input.email, expectedEmail);
  const passwordMatches = safelyMatches(input.password, expectedPassword);
  if (!emailMatches || !passwordMatches) {
    return Response.json({ error: "Invalid email or password." }, { status: 401 });
  }

  try {
    const token = createSessionToken(expectedEmail);
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

    return Response.json(
      { authenticated: true, email: expectedEmail },
      {
        headers: {
          "Cache-Control": "no-store",
          "Set-Cookie": `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${secure}`,
        },
      },
    );
  } catch (error) {
    console.error("Unable to create admin session:", error);
    return Response.json(
      { error: "Unable to create admin session." },
      { status: 500 },
    );
  }
}
