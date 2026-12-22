"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type ServiceOffering = { name: string; isMandatory: boolean };
type Provider = {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  subscriptionStatus: string;
  monthlyQuota: number;
  quotaUsed: number;
  servicesOffered: ServiceOffering[];
};
type PendingLead = {
  id: number;
  customerName: string;
  pendingReason: string | null;
  service: { name: string };
};
type Notification = {
  id: number;
  leadId: number;
  providerId: number;
  recipient: string;
  status: string;
  attempts: number;
  lastError: string | null;
};
type Payment = {
  id: string;
  providerId: number;
  amountInr: number;
  currency: string;
  status: string;
  gatewayRef: string;
  createdAt: string;
};
type PaymentEvent = {
  eventId: string;
  paymentId: string | null;
  eventType: string;
  status: string;
  signatureValid: boolean;
  processedAt: string;
};
type Overview = {
  systemState: { simulateNotificationFailure: boolean };
  providers: Provider[];
  pendingLeads: PendingLead[];
  notifications: Notification[];
  payments: Payment[];
  paymentEvents: PaymentEvent[];
};
type ApiResult = { status: number; ok: boolean; body: unknown };
type OperationOutcome = {
  statuses: number[];
  summary: string;
  details: unknown;
};
type OperationLog = OperationOutcome & {
  label: string;
  elapsedMs: number;
  error?: string;
};
type JsonRecord = Record<string, unknown>;

const names = [
  "Aarav Sharma",
  "Ananya Patel",
  "Vikram Singh",
  "Meera Iyer",
  "Rohan Gupta",
  "Priya Nair",
  "Arjun Reddy",
  "Kavya Joshi",
  "Ishaan Mehta",
  "Diya Verma",
];
const cities = [
  "Mumbai",
  "Delhi",
  "Bengaluru",
  "Hyderabad",
  "Pune",
  "Jaipur",
  "Kochi",
  "Ahmedabad",
  "Chennai",
  "Lucknow",
];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isProvider(value: unknown): value is Provider {
  return (
    isRecord(value) &&
    isNumber(value.id) &&
    isString(value.name) &&
    isString(value.email) &&
    typeof value.isActive === "boolean" &&
    isString(value.subscriptionStatus) &&
    isNumber(value.monthlyQuota) &&
    isNumber(value.quotaUsed) &&
    Array.isArray(value.servicesOffered) &&
    value.servicesOffered.every(
      (service) =>
        isRecord(service) &&
        isString(service.name) &&
        typeof service.isMandatory === "boolean",
    )
  );
}

function isPendingLead(value: unknown): value is PendingLead {
  return (
    isRecord(value) &&
    isNumber(value.id) &&
    isString(value.customerName) &&
    (value.pendingReason === null || isString(value.pendingReason)) &&
    isRecord(value.service) &&
    isString(value.service.name)
  );
}

function isNotification(value: unknown): value is Notification {
  return (
    isRecord(value) &&
    isNumber(value.id) &&
    isNumber(value.leadId) &&
    isNumber(value.providerId) &&
    isString(value.recipient) &&
    isString(value.status) &&
    isNumber(value.attempts) &&
    (value.lastError === null || isString(value.lastError))
  );
}

function isPayment(value: unknown): value is Payment {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isNumber(value.providerId) &&
    isNumber(value.amountInr) &&
    isString(value.currency) &&
    isString(value.status) &&
    isString(value.gatewayRef) &&
    isString(value.createdAt)
  );
}

function isPaymentEvent(value: unknown): value is PaymentEvent {
  return (
    isRecord(value) &&
    isString(value.eventId) &&
    (value.paymentId === null || isString(value.paymentId)) &&
    isString(value.eventType) &&
    isString(value.status) &&
    typeof value.signatureValid === "boolean" &&
    isString(value.processedAt)
  );
}

function parseOverview(value: unknown): Overview | null {
  if (
    !isRecord(value) ||
    !isRecord(value.systemState) ||
    typeof value.systemState.simulateNotificationFailure !== "boolean" ||
    !Array.isArray(value.providers) ||
    !Array.isArray(value.pendingLeads) ||
    !Array.isArray(value.notifications) ||
    !Array.isArray(value.payments) ||
    !Array.isArray(value.paymentEvents)
  ) {
    return null;
  }

  const providers = value.providers.filter(isProvider);
  const pendingLeads = value.pendingLeads.filter(isPendingLead);
  const notifications = value.notifications.filter(isNotification);
  const payments = value.payments.filter(isPayment);
  const paymentEvents = value.paymentEvents.filter(isPaymentEvent);

  if (
    providers.length !== value.providers.length ||
    pendingLeads.length !== value.pendingLeads.length ||
    notifications.length !== value.notifications.length ||
    payments.length !== value.payments.length ||
    paymentEvents.length !== value.paymentEvents.length
  ) {
    return null;
  }

  return {
    systemState: {
      simulateNotificationFailure:
        value.systemState.simulateNotificationFailure,
    },
    providers,
    pendingLeads,
    notifications,
    payments,
    paymentEvents,
  };
}

async function requestJson(
  path: string,
  method = "GET",
  payload?: unknown,
): Promise<ApiResult> {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await response.text();
  let body: unknown;

  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }

  return { status: response.status, ok: response.ok, body };
}

function messageFrom(value: unknown, fallback: string): string {
  return isRecord(value) && isString(value.error) ? value.error : fallback;
}

class OperationError extends Error {
  constructor(
    message: string,
    readonly statuses: number[],
    readonly details: unknown,
  ) {
    super(message);
  }
}

function requireOk(result: ApiResult, label: string): JsonRecord {
  if (!result.ok) {
    throw new OperationError(
      messageFrom(result.body, `${label} failed.`),
      [result.status],
      result.body,
    );
  }
  if (!isRecord(result.body)) {
    throw new OperationError(`${label} returned an invalid response.`, [result.status], result.body);
  }
  return result.body;
}

function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function makeMobile(used: Set<string>, counter: { current: number }): string {
  let mobile = "";
  do {
    counter.current += 1;
    mobile = String(
      6_000_000_000 + ((Date.now() * 100 + counter.current) % 4_000_000_000),
    );
  } while (used.has(mobile));
  used.add(mobile);
  return mobile;
}

function statusStyle(status: string): string {
  if (status === "SENT" || status === "SUCCEEDED" || status === "ACTIVE") {
    return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  }
  if (status === "FAILED" || status === "FAILED_PAYMENT" || status === "INACTIVE") {
    return "bg-rose-50 text-rose-700 ring-rose-600/20";
  }
  if (status === "PENDING" || status === "PENDING_ALLOCATION" || status === "DUPLICATE") {
    return "bg-amber-50 text-amber-800 ring-amber-600/20";
  }
  return "bg-slate-100 text-slate-700 ring-slate-500/15";
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyle(status)}`}
    >
      {status}
    </span>
  );
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
    >
      <div className="mb-5">
        <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
      </div>
      {children}
    </section>
  );
}

export function TestToolsClient() {
  const [authState, setAuthState] = useState<"checking" | "anonymous" | "authenticated">(
    "checking",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [operation, setOperation] = useState<OperationLog | null>(null);
  const [busyLabel, setBusyLabel] = useState("");
  const [serviceChoice, setServiceChoice] = useState("random");
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [providerId, setProviderId] = useState(1);
  const [lastPaymentId, setLastPaymentId] = useState("");
  const [lastEventId, setLastEventId] = useState("");
  const mobileCounter = useRef(0);

  const refreshOverview = useCallback(async (): Promise<Overview | null> => {
    try {
      const response = await requestJson("/api/test-tools/overview");
      if (!response.ok) {
        setOverviewError(messageFrom(response.body, "Unable to load testing overview."));
        return null;
      }

      const parsed = parseOverview(response.body);
      if (!parsed) {
        setOverviewError("The testing overview response was incomplete.");
        return null;
      }

      setOverview(parsed);
      setOverviewError("");
      return parsed;
    } catch (error) {
      setOverviewError(
        error instanceof Error ? error.message : "Unable to load testing overview.",
      );
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const response = await requestJson("/api/auth/me");
        if (!active) return;
        const body = isRecord(response.body) ? response.body : null;
        if (response.ok && body?.authenticated === true) {
          setAuthState("authenticated");
          if (isString(body.email)) setEmail(body.email);
          await refreshOverview();
        } else {
          setAuthState("anonymous");
        }
      } catch {
        if (active) {
          setAuthState("anonymous");
          setAuthError("Unable to check the administrator session.");
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [refreshOverview]);

  const runOperation = useCallback(
    async (
      label: string,
      action: () => Promise<OperationOutcome>,
      refreshAfter = true,
    ) => {
      const started = Date.now();
      setBusyLabel(label);
      try {
        const result = await action();
        setOperation({
          label,
          elapsedMs: Date.now() - started,
          ...result,
        });
      } catch (error) {
        const operationError =
          error instanceof OperationError ? error : null;
        setOperation({
          label,
          elapsedMs: Date.now() - started,
          statuses: operationError?.statuses ?? [],
          summary:
            error instanceof Error ? error.message : "The operation failed.",
          details: operationError?.details ?? {
            error: error instanceof Error ? error.message : "Unknown error",
          },
          error: error instanceof Error ? error.message : "The operation failed.",
        });
      } finally {
        setBusyLabel("");
        if (refreshAfter) await refreshOverview();
      }
    },
    [refreshOverview],
  );

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    await runOperation(
      "Admin login",
      async () => {
        const response = await requestJson("/api/auth/login", "POST", {
          email,
          password,
        });
        const body = requireOk(response, "Login");
        if (body.authenticated !== true || !isString(body.email)) {
          throw new OperationError("Login response was incomplete.", [response.status], body);
        }
        setPassword("");
        setEmail(body.email);
        setAuthState("authenticated");
        await refreshOverview();
        return {
          statuses: [response.status],
          summary: `Authenticated as ${body.email}.`,
          details: body,
        };
      },
      false,
    );
  }

  async function handleLogout() {
    await runOperation(
      "Admin logout",
      async () => {
        const response = await requestJson("/api/auth/logout", "POST");
        const body = requireOk(response, "Logout");
        setAuthState("anonymous");
        setOverview(null);
        setLastPaymentId("");
        setLastEventId("");
        return {
          statuses: [response.status],
          summary: "Administrator session ended.",
          details: body,
        };
      },
      false,
    );
  }

  async function generateLeads(count: number) {
    await runOperation(`Generate ${count} test lead${count === 1 ? "" : "s"}`, async () => {
      const usedMobiles = new Set<string>();
      const pairs = new Map<number, { mobile: string; serviceId: number }>();
      const inputs = Array.from({ length: count }, (_, index) => {
        const group = includeDuplicates ? Math.floor(index / 2) : index;
        let pair = pairs.get(group);
        if (!pair) {
          pair = {
            mobile: makeMobile(usedMobiles, mobileCounter),
            serviceId:
              serviceChoice === "random"
                ? 1 + Math.floor(Math.random() * 3)
                : Number(serviceChoice),
          };
          pairs.set(group, pair);
        }

        const customerName = names[Math.floor(Math.random() * names.length)];
        const city = cities[Math.floor(Math.random() * cities.length)];
        return {
          customerName,
          mobile: pair.mobile,
          city,
          serviceId: pair.serviceId,
          description: `Test enquiry from ${customerName} in ${city} requesting a consultation and estimate.`,
        };
      });

      const results = await Promise.all(
        inputs.map(async (input, index) => {
          try {
            const response = await requestJson("/api/leads", "POST", input);
            return { index: index + 1, status: response.status, body: response.body };
          } catch (error) {
            return {
              index: index + 1,
              status: null,
              body: { error: error instanceof Error ? error.message : "Network error" },
            };
          }
        }),
      );
      const allocated = results.filter(({ status }) => status === 201).length;
      const pending = results.filter(({ status }) => status === 202).length;
      const duplicate = results.filter(({ status }) => status === 409).length;
      const errors = results.filter(
        ({ status }) => status === null || ![201, 202, 409].includes(status),
      ).length;

      return {
        statuses: results.flatMap(({ status }) => (status === null ? [] : [status])),
        summary: `Allocated ${allocated} · Pending ${pending} · Duplicate blocked ${duplicate} · Errors ${errors}`,
        details: {
          counts: { allocated, pending, duplicate, errors },
          responses: results,
        },
      };
    });
  }

  async function createPendingPayment(): Promise<{
    paymentId: string;
    status: number;
    body: JsonRecord;
  }> {
    const response = await requestJson("/api/subscribe", "POST", { providerId });
    const body = requireOk(response, "Create pending subscription");
    if (!isString(body.paymentId)) {
      throw new OperationError("Subscription response has no payment ID.", [response.status], body);
    }
    setLastPaymentId(body.paymentId);
    return { paymentId: body.paymentId, status: response.status, body };
  }

  async function simulateWebhook(action: "success" | "failed" | "duplicate" | "invalid_signature") {
    await runOperation(`Simulate ${action.replace("_", " ")} webhook`, async () => {
      const statuses: number[] = [];
      let paymentId = lastPaymentId;
      let pendingPayment: JsonRecord | null = null;
      if (!paymentId) {
        const created = await createPendingPayment();
        paymentId = created.paymentId;
        statuses.push(created.status);
        pendingPayment = created.body;
      }

      const quotaBefore = overview?.providers.find((provider) => provider.id === providerId)?.quotaUsed;
      const response = await requestJson("/api/test-tools/webhook-sim", "POST", {
        action,
        providerId,
        paymentId,
        ...(action === "duplicate" && lastEventId ? { eventId: lastEventId } : {}),
      });
      statuses.push(response.status);
      const body = requireOk(response, "Webhook simulation");
      if (!isNumber(body.webhookStatus)) {
        throw new OperationError("Webhook simulator response was incomplete.", statuses, body);
      }
      statuses.push(body.webhookStatus);

      const expectedWebhookStatus = action === "invalid_signature" ? 401 : 200;
      if (body.webhookStatus !== expectedWebhookStatus) {
        throw new OperationError(
          `Expected webhook HTTP ${expectedWebhookStatus}, received ${body.webhookStatus}.`,
          statuses,
          body,
        );
      }

      if (action !== "invalid_signature") {
        if (isString(body.usedEventId)) setLastEventId(body.usedEventId);
        if (isString(body.usedPaymentId)) setLastPaymentId(body.usedPaymentId);
      }

      let quotaCheck: { before: number | null; after: number | null; unchanged: boolean | null } | null =
        null;
      if (action === "invalid_signature") {
        const refreshed = await refreshOverview();
        const quotaAfter = refreshed?.providers.find((provider) => provider.id === providerId)?.quotaUsed;
        quotaCheck = {
          before: quotaBefore ?? null,
          after: quotaAfter ?? null,
          unchanged:
            quotaBefore === undefined || quotaAfter === undefined
              ? null
              : quotaBefore === quotaAfter,
        };
      }

      return {
        statuses,
        summary:
          action === "invalid_signature"
            ? `Invalid signature rejected with HTTP 401; quota unchanged: ${quotaCheck?.unchanged === true ? "yes" : quotaCheck?.unchanged === false ? "no" : "not available"}.`
            : `Webhook ${action} accepted with HTTP ${body.webhookStatus}.`,
        details: {
          ...(pendingPayment ? { createdPayment: pendingPayment } : {}),
          ...body,
          ...(quotaCheck ? { quotaCheck } : {}),
        },
      };
    });
  }

  async function toggleNotificationFailure(enabled: boolean) {
    await runOperation("Update email failure simulation", async () => {
      const response = await requestJson("/api/test-tools/settings", "PATCH", {
        simulateNotificationFailure: enabled,
      });
      const body = requireOk(response, "Update notification settings");
      return {
        statuses: [response.status],
        summary: `Simulated email failure ${enabled ? "enabled" : "disabled"}.`,
        details: body,
      };
    });
  }

  async function toggleProvider(provider: Provider) {
    await runOperation(`${provider.isActive ? "Deactivate" : "Activate"} ${provider.name}`, async () => {
      const response = await requestJson(
        `/api/test-tools/provider/${provider.id}`,
        "PATCH",
        { isActive: !provider.isActive },
      );
      const body = requireOk(response, "Update provider");
      return {
        statuses: [response.status],
        summary: `${provider.name} is now ${provider.isActive ? "inactive" : "active"}.`,
        details: body,
      };
    });
  }

  async function retryLead(lead: PendingLead) {
    await runOperation(`Retry allocation for lead ${lead.id}`, async () => {
      const response = await requestJson(`/api/test-tools/leads/${lead.id}/retry`, "POST");
      const body = requireOk(response, "Retry lead allocation");
      const leadResult = isRecord(body.lead) ? body.lead : {};
      return {
        statuses: [response.status],
        summary: `Lead ${lead.id}: ${isString(leadResult.status) ? leadResult.status : "retry completed"}.`,
        details: body,
      };
    });
  }

  async function retryNotification(notificationId: number) {
    await runOperation(`Retry notification ${notificationId}`, async () => {
      const response = await requestJson(
        `/api/test-tools/notifications/${notificationId}/retry`,
        "POST",
      );
      const body = requireOk(response, "Retry notification");
      return {
        statuses: [response.status],
        summary: `Notification ${notificationId} retry completed.`,
        details: body,
      };
    });
  }

  async function retryAllNotifications() {
    await runOperation("Retry all failed notifications", async () => {
      const response = await requestJson(
        "/api/test-tools/notifications/retry-failed",
        "POST",
      );
      const body = requireOk(response, "Retry failed notifications");
      return {
        statuses: [response.status],
        summary: `Attempted ${isNumber(body.attempted) ? body.attempted : 0} retries · Succeeded ${isNumber(body.succeeded) ? body.succeeded : 0} · Failed ${isNumber(body.failed) ? body.failed : 0}.`,
        details: body,
      };
    });
  }

  const disabled = Boolean(busyLabel);
  const actionButton =
    "inline-flex min-h-10 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50";
  const secondaryButton =
    "inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50";
  const inputStyle =
    "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="mb-7">
        <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">
          Administration
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
          Test Tools
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Exercise allocation, subscriptions, webhooks, and recovery against the live database.
          All controls below use the protected server APIs.
        </p>
      </div>

      {operation && (
        <section
          aria-live="polite"
          className={`mb-7 rounded-2xl border p-5 shadow-sm ${
            operation.error
              ? "border-rose-200 bg-rose-50"
              : "border-indigo-200 bg-indigo-50"
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Latest operation
              </p>
              <h2 className="mt-1 text-base font-semibold text-slate-950">
                {operation.label}
              </h2>
              <p className="mt-1 text-sm text-slate-700">{operation.summary}</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-white px-3 py-1.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                {operation.elapsedMs} ms
              </span>
              {operation.statuses.map((status, index) => (
                <span
                  key={`${status}-${index}`}
                  className="rounded-full bg-white px-3 py-1.5 font-semibold text-slate-700 ring-1 ring-slate-200"
                >
                  HTTP {status}
                </span>
              ))}
            </div>
          </div>
          <details className="mt-4 rounded-lg border border-slate-200 bg-white">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-600">
              Exact response JSON
            </summary>
            <pre className="max-h-96 overflow-auto border-t border-slate-200 p-4 text-xs leading-5 text-slate-800">
              {JSON.stringify(operation.details, null, 2)}
            </pre>
          </details>
        </section>
      )}

      {authState === "checking" ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600 shadow-sm">
          Checking administrator session...
        </div>
      ) : authState === "anonymous" ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-semibold text-slate-950">Admin login</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Use the administrator credentials configured in the environment variables
            documented in the project README.md. No credentials are stored in this page.
          </p>
          {authError && (
            <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
              {authError}
            </p>
          )}
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Admin email
              <input
                autoComplete="username"
                className={`${inputStyle} mt-1.5`}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Password
              <input
                autoComplete="current-password"
                className={`${inputStyle} mt-1.5`}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <button type="submit" className={`${actionButton} w-full`} disabled={disabled}>
              {busyLabel === "Admin login" ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </div>
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-emerald-900">
              Signed in{email ? ` as ${email}` : ""}. Overview refreshes after each action.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={secondaryButton}
                onClick={() =>
                  void runOperation("Refresh overview", async () => {
                    const snapshot = await refreshOverview();
                    if (!snapshot) throw new Error("Unable to refresh overview.");
                    return {
                      statuses: [200],
                      summary: `Loaded ${snapshot.providers.length} providers, ${snapshot.pendingLeads.length} pending leads, and ${snapshot.notifications.length} notifications.`,
                      details: snapshot,
                    };
                  }, false)
                }
                disabled={disabled}
              >
                Refresh Overview
              </button>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => void handleLogout()}
                disabled={disabled}
              >
                Logout
              </button>
            </div>
          </div>

          {overviewError && (
            <p role="alert" className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {overviewError}
            </p>
          )}

          <div className="space-y-6">
            <Section
              id="lead-generator"
              title="A. Lead & Concurrency Generator"
              description="Send independent, simultaneous requests to the real lead API. Duplicate mode deliberately repeats a mobile/service pair."
            >
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <label className="text-sm font-medium text-slate-700">
                  Service
                  <select
                    className={`${inputStyle} mt-1.5`}
                    value={serviceChoice}
                    onChange={(event) => setServiceChoice(event.target.value)}
                  >
                    <option value="random">Random</option>
                    <option value="1">Service 1</option>
                    <option value="2">Service 2</option>
                    <option value="3">Service 3</option>
                  </select>
                </label>
                <label className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
                  <input
                    className="size-4 accent-indigo-600"
                    type="checkbox"
                    checked={includeDuplicates}
                    onChange={(event) => setIncludeDuplicates(event.target.checked)}
                  />
                  Include duplicate mobile pairs (tests DB-level dedupe)
                </label>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                {[1, 10, 20].map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={actionButton}
                    onClick={() => void generateLeads(count)}
                    disabled={disabled}
                  >
                    {busyLabel.startsWith("Generate") && disabled
                      ? "Generating..."
                      : `Generate ${count}${count === 1 ? " Test Lead" : " Simultaneously"}`}
                  </button>
                ))}
              </div>
            </Section>

            <Section
              id="payment-simulator"
              title="B. Payment & Webhook Simulation"
              description="The server signs webhook requests; the webhook secret is never sent to this browser."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-700">
                  Provider
                  <select
                    className={`${inputStyle} mt-1.5`}
                    value={providerId}
                    onChange={(event) => {
                      setProviderId(Number(event.target.value));
                      setLastPaymentId("");
                      setLastEventId("");
                    }}
                  >
                    {Array.from({ length: 8 }, (_, index) => (
                      <option key={index + 1} value={index + 1}>
                        Provider {index + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-col justify-end gap-1 text-xs text-slate-600">
                  <span>Last payment: {lastPaymentId || "none selected"}</span>
                  <span>Last event: {lastEventId || "none yet"}</span>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={disabled}
                  onClick={() =>
                    void runOperation("Create pending subscription", async () => {
                      const result = await createPendingPayment();
                      return {
                        statuses: [result.status],
                        summary: `Pending payment ${result.paymentId} created for Provider ${providerId}.`,
                        details: result.body,
                      };
                    })
                  }
                >
                  Create Pending Subscription
                </button>
                <button
                  type="button"
                  className={actionButton}
                  disabled={disabled}
                  onClick={() => void simulateWebhook("success")}
                >
                  Simulate Successful Payment
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={disabled}
                  onClick={() => void simulateWebhook("failed")}
                >
                  Simulate Failed Payment
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={disabled || !lastEventId}
                  onClick={() => void simulateWebhook("duplicate")}
                >
                  Trigger Duplicate Webhook Event
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={disabled}
                  onClick={() => void simulateWebhook("invalid_signature")}
                >
                  Test Invalid Webhook Signature
                </button>
              </div>
            </Section>

            <Section
              id="fault-recovery"
              title="C. Fault Recovery Controls"
              description="Toggle notification delivery failures and provider eligibility. Updates persist in PostgreSQL."
            >
              <label className="flex items-center gap-3 text-sm font-medium text-slate-800">
                <input
                  className="size-4 accent-indigo-600"
                  type="checkbox"
                  checked={overview?.systemState.simulateNotificationFailure ?? false}
                  onChange={(event) => void toggleNotificationFailure(event.target.checked)}
                  disabled={disabled || !overview}
                />
                Simulate Email Notification Failure
              </label>
              <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Services</th>
                      <th className="px-4 py-3">Quota Used / 10</th>
                      <th className="px-4 py-3">Remaining</th>
                      <th className="px-4 py-3">Subscription</th>
                      <th className="px-4 py-3">Availability</th>
                      <th className="px-4 py-3">Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {(overview?.providers ?? []).map((provider) => (
                      <tr key={provider.id}>
                        <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                          {provider.name}
                        </td>
                        <td className="min-w-52 px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {provider.servicesOffered.map((service, index) => (
                              <span
                                key={`${service.name}-${index}`}
                                className="rounded-full bg-indigo-50 px-2 py-1 text-xs text-indigo-700"
                              >
                                {service.name}{service.isMandatory ? " · Mandatory" : ""}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                          {provider.quotaUsed} / {provider.monthlyQuota}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {Math.max(provider.monthlyQuota - provider.quotaUsed, 0)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={provider.subscriptionStatus} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={provider.isActive ? "ACTIVE" : "INACTIVE"} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <button
                            type="button"
                            className={secondaryButton}
                            onClick={() => void toggleProvider(provider)}
                            disabled={disabled}
                          >
                            Set {provider.isActive ? "Inactive" : "Active"}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!overview?.providers.length && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                          Provider records are loading.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section
              id="pending-allocations"
              title="D. Pending Allocations"
              description="Retry a saved lead after correcting provider availability or quota."
            >
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Lead</th>
                      <th className="px-4 py-3">Service</th>
                      <th className="px-4 py-3">Pending reason</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(overview?.pendingLeads ?? []).map((lead) => (
                      <tr key={lead.id}>
                        <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                          #{lead.id} · {lead.customerName}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                          {lead.service.name}
                        </td>
                        <td className="min-w-64 px-4 py-3 text-slate-600">
                          {lead.pendingReason || "Waiting for eligible providers."}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className={secondaryButton}
                            onClick={() => void retryLead(lead)}
                            disabled={disabled}
                          >
                            Retry Allocation
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!overview?.pendingLeads.length && (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                          No pending allocations.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section
              id="notification-logs"
              title="E. Notification Logs"
              description="Retry email logs without recreating lead assignments."
            >
              <div className="mb-4">
                <button
                  type="button"
                  className={actionButton}
                  onClick={() => void retryAllNotifications()}
                  disabled={disabled || !overview?.notifications.some((item) => item.status === "FAILED")}
                >
                  Retry All Failed Notifications
                </button>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Lead ID</th>
                      <th className="px-4 py-3">Recipient</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Attempts</th>
                      <th className="px-4 py-3">Last error</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(overview?.notifications ?? []).map((notification) => (
                      <tr key={notification.id}>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-800">
                          {overview?.providers.find((item) => item.id === notification.providerId)?.name ??
                            `Provider ${notification.providerId}`}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{notification.leadId}</td>
                        <td className="px-4 py-3 text-slate-700">{notification.recipient}</td>
                        <td className="px-4 py-3"><StatusBadge status={notification.status} /></td>
                        <td className="px-4 py-3 text-slate-700">{notification.attempts}</td>
                        <td className="min-w-56 px-4 py-3 text-slate-600">
                          {notification.lastError || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className={secondaryButton}
                            onClick={() => void retryNotification(notification.id)}
                            disabled={disabled}
                          >
                            Retry
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!overview?.notifications.length && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                          No notification logs yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section
              id="payment-history"
              title="F. Payment & Webhook Event History"
              description="Most recent payment records and webhook audit events."
            >
              <h3 className="mb-3 text-sm font-semibold text-slate-800">Payments</h3>
              <div className="mb-7 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Payment ID</th>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Gateway reference</th>
                      <th className="px-4 py-3">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(overview?.payments ?? []).map((payment) => (
                      <tr key={payment.id}>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">
                          {payment.id}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{payment.providerId}</td>
                        <td className="px-4 py-3 text-slate-700">
                          {payment.amountInr} {payment.currency}
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={payment.status} /></td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
                          {payment.gatewayRef}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          {dateLabel(payment.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {!overview?.payments.length && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No payments recorded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <h3 className="mb-3 text-sm font-semibold text-slate-800">Payment events</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Event ID</th>
                      <th className="px-4 py-3">Payment ID</th>
                      <th className="px-4 py-3">Event type</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Signature valid</th>
                      <th className="px-4 py-3">Processed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(overview?.paymentEvents ?? []).map((event) => (
                      <tr key={event.eventId}>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">
                          {event.eventId}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
                          {event.paymentId ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{event.eventType}</td>
                        <td className="px-4 py-3"><StatusBadge status={event.status} /></td>
                        <td className="px-4 py-3 text-slate-700">
                          {event.signatureValid ? "Yes" : "No"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          {dateLabel(event.processedAt)}
                        </td>
                      </tr>
                    ))}
                    {!overview?.paymentEvents.length && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No payment events recorded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Section>
          </div>
        </>
      )}
    </div>
  );
}
