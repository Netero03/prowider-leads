import { z } from "zod";

export function normalizeMobile(raw: string): string {
  let digits = raw.replace(/\D/g, "");

  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }

  return digits;
}

export const createLeadSchema = z.object({
  customerName: z.string().trim().min(2).max(100),
  mobile: z
    .string()
    .transform(normalizeMobile)
    .refine((mobile) => /^\d{10,15}$/.test(mobile), {
      message: "Mobile must contain 10 to 15 digits after normalization.",
    }),
  city: z.string().trim().min(2).max(80),
  serviceId: z.number().int().min(1).max(3),
  description: z.string().trim().min(5).max(1000),
});

export const subscribeSchema = z.object({
  providerId: z.number().int().min(1).max(8),
  amountInr: z.number().int().positive().default(999),
});

export const webhookSchema = z.object({
  eventId: z.string().min(3),
  paymentId: z.string().optional(),
  gatewayRef: z.string().optional(),
  providerId: z.number().int().optional(),
  eventType: z.enum(["payment.succeeded", "payment.failed"]),
  timestamp: z.string().optional(),
});
