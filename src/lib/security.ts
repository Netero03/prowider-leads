import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "prowider_admin_session";

function getSecret(secret: string | undefined, name: string): string {
  const resolvedSecret = secret ?? process.env[name];

  if (!resolvedSecret) {
    throw new Error(`${name} must be configured.`);
  }

  return resolvedSecret;
}

function sign(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function signaturesMatch(expected: string, provided: string): boolean {
  if (!/^[\da-f]{64}$/i.test(provided)) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected, "hex");
  const providedBuffer = Buffer.from(provided, "hex");

  return (
    expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

export function signWebhookPayload(
  rawBody: string,
  secret?: string,
): string {
  return sign(rawBody, getSecret(secret, "WEBHOOK_SECRET"));
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret?: string,
): boolean {
  if (!signature) {
    return false;
  }

  const resolvedSecret = secret ?? process.env.WEBHOOK_SECRET;
  if (!resolvedSecret) {
    return false;
  }

  const provided = signature.trim().replace(/^sha256=/i, "");
  const expected = sign(rawBody, resolvedSecret);

  return signaturesMatch(expected, provided);
}

export function createSessionToken(email: string): string {
  const secret = getSecret(undefined, "SESSION_SECRET");
  const payload = Buffer.from(
    JSON.stringify({
      email,
      role: "admin",
      exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    }),
  ).toString("base64url");

  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(
  token: string | undefined,
): { email: string; role: string } | null {
  const secret = process.env.SESSION_SECRET;
  if (!token || !secret) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [payload, providedSignature] = parts;
  const expectedSignature = sign(payload, secret);
  if (!signaturesMatch(expectedSignature, providedSignature)) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("email" in parsed) ||
      typeof parsed.email !== "string" ||
      !("role" in parsed) ||
      typeof parsed.role !== "string" ||
      !("exp" in parsed) ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return { email: parsed.email, role: parsed.role };
  } catch {
    return null;
  }
}

export async function requireAdmin(
  request: Request,
): Promise<{ email: string } | null> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const cookiePrefix = `${SESSION_COOKIE_NAME}=`;
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookiePrefix));

  if (!cookie) {
    return null;
  }

  const session = verifySessionToken(cookie.slice(cookiePrefix.length));
  if (!session || session.role !== "admin") {
    return null;
  }

  return { email: session.email };
}

export function unauthorizedResponse(): Response {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}
