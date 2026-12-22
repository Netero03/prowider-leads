import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAdmin, signWebhookPayload, unauthorizedResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

const simulatorSchema = z.object({
  action: z.enum(["success", "failed", "duplicate", "invalid_signature"]),
  providerId: z.number().int(),
  paymentId: z.string().optional(),
  eventId: z.string().min(3).optional(),
});

export async function POST(request: Request): Promise<Response> {
  if (!(await requireAdmin(request))) {
    return unauthorizedResponse();
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = simulatorSchema.safeParse(input);
  if (!parsed.success) {
    return Response.json(
      { error: "Webhook simulator request validation failed.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  if (parsed.data.action === "duplicate" && !parsed.data.eventId) {
    return Response.json(
      { error: "eventId is required to replay a duplicate webhook." },
      { status: 400 },
    );
  }

  const usedEventId = parsed.data.eventId ?? `evt_${randomUUID()}`;
  const usedPaymentId = parsed.data.paymentId ?? null;
  const rawBody = JSON.stringify({
    eventId: usedEventId,
    ...(usedPaymentId ? { paymentId: usedPaymentId } : {}),
    providerId: parsed.data.providerId,
    eventType:
      parsed.data.action === "failed"
        ? "payment.failed"
        : "payment.succeeded",
    timestamp: new Date().toISOString(),
  });
  const signature =
    parsed.data.action === "invalid_signature"
      ? "sha256=deadbeefinvalid"
      : (() => {
          try {
            return `sha256=${signWebhookPayload(rawBody)}`;
          } catch (error) {
            console.error("Unable to sign simulated webhook:", error);
            return null;
          }
        })();

  if (!signature) {
    return Response.json(
      { error: "Unable to sign simulated webhook." },
      { status: 500 },
    );
  }

  try {
    const webhookUrl = new URL("/api/webhook/payment-success", request.url);
    const webhookResponse = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": signature,
      },
      body: rawBody,
    });

    const responseText = await webhookResponse.text();
    let responseBody: unknown;
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = { raw: responseText };
    }

    return Response.json({
      webhookStatus: webhookResponse.status,
      responseBody,
      usedEventId,
      usedPaymentId,
    });
  } catch (error) {
    console.error("Unable to call payment webhook from simulator:", error);
    return Response.json(
      { error: "Unable to call payment webhook." },
      { status: 502 },
    );
  }
}
