"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

type FormValues = {
  customerName: string;
  mobile: string;
  city: string;
  serviceId: string;
  description: string;
};

type FormField = keyof FormValues;

type AssignedProvider = {
  assignmentId: number;
  providerId: number;
  providerName: string;
  isMandatory: boolean;
};

type Notification = {
  assignmentId: number;
  status: string;
  error?: string;
};

type Feedback =
  | {
      kind: "allocated";
      leadId: number;
      assignments: AssignedProvider[];
      notifications: Notification[];
    }
  | { kind: "pending"; leadId: number; pendingReason: string }
  | { kind: "duplicate" };

const initialForm: FormValues = {
  customerName: "",
  mobile: "",
  city: "",
  serviceId: "",
  description: "",
};

const serviceDescriptions: Record<string, string> = {
  "1": "Provider 1 is mandatory; 2 of Providers 2, 3, and 4 rotate in.",
  "2": "Provider 5 is mandatory; 2 of Providers 6, 7, and 8 rotate in.",
  "3": "Providers 1 and 4 are mandatory; 1 of Providers 2, 3, 5, 6, 7, and 8 rotates in.",
};

const fieldLabels: Record<FormField, string> = {
  customerName: "Customer name",
  mobile: "Mobile number",
  city: "City",
  serviceId: "Service type",
  description: "Description",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readAssignedProviders(value: unknown): AssignedProvider[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.assignmentId !== "number" ||
      typeof item.providerId !== "number" ||
      typeof item.providerName !== "string" ||
      typeof item.isMandatory !== "boolean"
    ) {
      return [];
    }

    return [
      {
        assignmentId: item.assignmentId,
        providerId: item.providerId,
        providerName: item.providerName,
        isMandatory: item.isMandatory,
      },
    ];
  });
}

function readNotifications(value: unknown): Notification[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.assignmentId !== "number" ||
      typeof item.status !== "string"
    ) {
      return [];
    }

    return [
      {
        assignmentId: item.assignmentId,
        status: item.status,
        ...(typeof item.error === "string" ? { error: item.error } : {}),
      },
    ];
  });
}

export default function RequestServicePage() {
  const [form, setForm] = useState(initialForm);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FormField, string>>>({});
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  function clearFeedback() {
    setFeedback(null);
    setFormError("");
    setFieldErrors({});
  }

  function updateField(field: FormField, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFeedback(null);
    setFormError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          serviceId: Number(form.serviceId),
        }),
      });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (response.status === 409) {
        setFeedback({ kind: "duplicate" });
        return;
      }

      if (response.status === 400) {
        const issues = isRecord(payload) ? payload.issues : undefined;
        const nextErrors: Partial<Record<FormField, string>> = {};
        if (Array.isArray(issues)) {
          for (const issue of issues) {
            if (
              !isRecord(issue) ||
              !Array.isArray(issue.path) ||
              typeof issue.message !== "string"
            ) {
              continue;
            }

            const field = issue.path[0];
            if (
              typeof field === "string" &&
              field in fieldLabels &&
              !nextErrors[field as FormField]
            ) {
              nextErrors[field as FormField] = issue.message;
            }
          }
        }

        setFieldErrors(nextErrors);
        setFormError(
          Object.keys(nextErrors).length === 0
            ? "Please check the form and try again."
            : "Some details need your attention.",
        );
        return;
      }

      if ((response.status === 201 || response.status === 202) && isRecord(payload)) {
        const lead = isRecord(payload.lead) ? payload.lead : null;
        const allocation = isRecord(payload.allocation)
          ? payload.allocation
          : null;

        if (typeof lead?.id !== "number" || !allocation) {
          throw new Error("The server returned an incomplete lead response.");
        }

        if (response.status === 201 && allocation.status === "ALLOCATED") {
          setFeedback({
            kind: "allocated",
            leadId: lead.id,
            assignments: readAssignedProviders(allocation.assignments),
            notifications: readNotifications(payload.notifications),
          });
          return;
        }

        if (response.status === 202 && allocation.status === "PENDING_ALLOCATION") {
          setFeedback({
            kind: "pending",
            leadId: lead.id,
            pendingReason:
              typeof allocation.pendingReason === "string"
                ? allocation.pendingReason
                : "Provider capacity is currently unavailable.",
          });
          return;
        }
      }

      const message =
        isRecord(payload) && typeof payload.error === "string"
          ? payload.error
          : "We couldn’t submit your enquiry. Please try again.";
      throw new Error(message);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "We couldn’t submit your enquiry. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function resetForm() {
    setForm(initialForm);
    setFieldErrors({});
    setFeedback(null);
    setFormError("");
  }

  const inputClassName =
    "mt-2 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-950 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";

  return (
    <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <section>
          <div className="mb-7 max-w-2xl">
            <p className="text-sm font-semibold text-indigo-700">
              Public service enquiry
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Tell us what you need
            </h1>
            <p className="mt-3 text-base leading-7 text-slate-600">
              Share a few details and we’ll route your enquiry to the right
              providers. No account is needed.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="customerName"
                  className="text-sm font-semibold text-slate-800"
                >
                  Customer name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="customerName"
                  name="customerName"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={100}
                  value={form.customerName}
                  onChange={(event) =>
                    updateField("customerName", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.customerName)}
                  aria-describedby={
                    fieldErrors.customerName
                      ? "customerName-error"
                      : undefined
                  }
                  className={`${inputClassName} ${
                    fieldErrors.customerName
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : ""
                  }`}
                />
                {fieldErrors.customerName && (
                  <p
                    id="customerName-error"
                    className="mt-1.5 text-sm text-rose-700"
                  >
                    {fieldErrors.customerName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="mobile"
                  className="text-sm font-semibold text-slate-800"
                >
                  Mobile number <span className="text-rose-600">*</span>
                </label>
                <input
                  id="mobile"
                  name="mobile"
                  type="tel"
                  autoComplete="tel"
                  required
                  maxLength={24}
                  value={form.mobile}
                  onChange={(event) => updateField("mobile", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.mobile)}
                  aria-describedby={
                    fieldErrors.mobile
                      ? "mobile-hint mobile-error"
                      : "mobile-hint"
                  }
                  className={`${inputClassName} ${
                    fieldErrors.mobile
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : ""
                  }`}
                />
                <p id="mobile-hint" className="mt-1.5 text-xs leading-5 text-slate-500">
                  10–15 digits; same number blocked for same service, allowed
                  for different services.
                </p>
                {fieldErrors.mobile && (
                  <p id="mobile-error" className="mt-1.5 text-sm text-rose-700">
                    {fieldErrors.mobile}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="city"
                  className="text-sm font-semibold text-slate-800"
                >
                  City <span className="text-rose-600">*</span>
                </label>
                <input
                  id="city"
                  name="city"
                  autoComplete="address-level2"
                  required
                  minLength={2}
                  maxLength={80}
                  value={form.city}
                  onChange={(event) => updateField("city", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.city)}
                  aria-describedby={fieldErrors.city ? "city-error" : undefined}
                  className={`${inputClassName} ${
                    fieldErrors.city
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : ""
                  }`}
                />
                {fieldErrors.city && (
                  <p id="city-error" className="mt-1.5 text-sm text-rose-700">
                    {fieldErrors.city}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="serviceId"
                  className="text-sm font-semibold text-slate-800"
                >
                  Service type <span className="text-rose-600">*</span>
                </label>
                <select
                  id="serviceId"
                  name="serviceId"
                  required
                  value={form.serviceId}
                  onChange={(event) =>
                    updateField("serviceId", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.serviceId)}
                  aria-describedby={
                    fieldErrors.serviceId
                      ? "service-hint service-error"
                      : "service-hint"
                  }
                  className={`${inputClassName} ${
                    fieldErrors.serviceId
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : ""
                  }`}
                >
                  <option value="" disabled>
                    Choose a service
                  </option>
                  <option value="1">Service 1</option>
                  <option value="2">Service 2</option>
                  <option value="3">Service 3</option>
                </select>
                <p
                  id="service-hint"
                  className="mt-1.5 text-xs leading-5 text-slate-500"
                >
                  {serviceDescriptions[form.serviceId] ??
                    "Choose a service to see how its provider team is formed."}
                </p>
                {fieldErrors.serviceId && (
                  <p
                    id="service-error"
                    className="mt-1.5 text-sm text-rose-700"
                  >
                    {fieldErrors.serviceId}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5">
              <label
                htmlFor="description"
                className="text-sm font-semibold text-slate-800"
              >
                Description of requirement{" "}
                <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="description"
                name="description"
                required
                minLength={5}
                maxLength={1000}
                rows={5}
                value={form.description}
                onChange={(event) =>
                  updateField("description", event.target.value)
                }
                aria-invalid={Boolean(fieldErrors.description)}
                aria-describedby={
                  fieldErrors.description
                    ? "description-error"
                    : undefined
                }
                className={`${inputClassName} min-h-32 resize-y py-3 ${
                  fieldErrors.description
                    ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                    : ""
                }`}
              />
              {fieldErrors.description && (
                <p
                  id="description-error"
                  className="mt-1.5 text-sm text-rose-700"
                >
                  {fieldErrors.description}
                </p>
              )}
            </div>

            {formError && (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
              >
                {formError}
              </p>
            )}

            <div className="mt-7 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Your details are shared only with providers assigned to this enquiry.
              </p>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isSubmitting && (
                  <span
                    aria-hidden="true"
                    className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                )}
                {isSubmitting ? "Submitting enquiry…" : "Submit enquiry"}
              </button>
            </div>
          </form>

          {feedback?.kind === "allocated" && (
            <section
              role="status"
              aria-live="polite"
              className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6"
            >
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-emerald-800">
                    Enquiry received and distributed
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-emerald-950">
                    Lead #{feedback.leadId}
                  </h2>
                </div>
                <span className="mt-2 w-fit rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 sm:mt-0">
                  3 provider assignments
                </span>
              </div>

              <ul className="mt-4 grid gap-2 sm:grid-cols-3">
                {feedback.assignments.map((provider) => (
                  <li
                    key={provider.assignmentId}
                    className="rounded-xl border border-emerald-200/80 bg-white/80 px-3.5 py-3"
                  >
                    <p className="font-semibold text-slate-900">
                      {provider.providerName}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {provider.isMandatory ? "Mandatory provider" : "Rotating provider"}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="mt-4 border-t border-emerald-200 pt-4">
                <p className="text-sm font-semibold text-emerald-950">
                  Notification delivery
                </p>
                <p className="mt-1 text-sm text-emerald-800">
                  {feedback.notifications.filter(({ status }) => status === "SENT").length}{" "}
                  sent ·{" "}
                  {feedback.notifications.filter(({ status }) => status === "FAILED").length}{" "}
                  failed
                </p>
                {feedback.notifications.some(({ status }) => status === "FAILED") && (
                  <p className="mt-1 text-xs text-emerald-800">
                    The lead is saved. An administrator can retry failed notifications.
                  </p>
                )}
              </div>

              <FeedbackActions onReset={resetForm} />
            </section>
          )}

          {feedback?.kind === "pending" && (
            <section
              role="status"
              aria-live="polite"
              className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6"
            >
              <p className="text-sm font-semibold text-amber-900">
                Enquiry safely saved — allocation is pending
              </p>
              <p className="mt-1 text-sm text-amber-800">
                Lead #{feedback.leadId} is stored and can be retried when provider
                capacity is available.
              </p>
              <p className="mt-3 rounded-lg bg-white/70 px-3 py-2 text-sm text-amber-950">
                {feedback.pendingReason}
              </p>
              <FeedbackActions onReset={resetForm} />
            </section>
          )}

          {feedback?.kind === "duplicate" && (
            <section
              role="alert"
              className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:p-6"
            >
              <p className="text-sm font-semibold text-rose-900">
                This enquiry was not submitted
              </p>
              <p className="mt-1 text-sm leading-6 text-rose-800">
                The same mobile number can only have one enquiry for a given
                service. Try a different service to test a separate enquiry.
              </p>
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => updateField("serviceId", "")}
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-rose-800 underline decoration-rose-300 underline-offset-4 hover:text-rose-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
                >
                  Choose another service
                </button>
              </div>
            </section>
          )}
        </section>

        <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-8">
          <p className="text-sm font-semibold text-indigo-700">What happens next?</p>
          <ol className="mt-4 space-y-4">
            {[
              ["01", "Your enquiry is checked", "We normalize the number and prevent same-service duplicates."],
              ["02", "Providers are selected", "Mandatory providers are included; rotating slots respect quotas."],
              ["03", "You can track distribution", "The dashboard reflects saved and allocated enquiries."],
            ].map(([number, title, description]) => (
              <li key={number} className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
                  {number}
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{title}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            href="/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Open dashboard in a new tab
          </Link>
        </aside>
      </div>
    </div>
  );
}

function FeedbackActions({ onReset }: { onReset: () => void }) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-200/70 pt-4">
      <button
        type="button"
        onClick={onReset}
        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-white px-3.5 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        Submit another enquiry
      </button>
      <Link
        href="/dashboard"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-indigo-700 transition hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        Watch dashboard updates
      </Link>
    </div>
  );
}
