"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type ServiceOffered = {
  id: number;
  code: string;
  name: string;
  isMandatory: boolean;
  rotationOrder: number;
};

type DashboardLead = {
  customerName: string;
  mobile: string;
  city: string;
  serviceName: string;
  serviceId: number;
  description: string;
  receivedAt: string;
  isMandatory: boolean;
};

type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

type Provider = {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  subscriptionStatus: string;
  monthlyQuota: number;
  quotaUsed: number;
  remainingQuota: number;
  totalLeadsReceived: number;
  servicesOffered: ServiceOffered[];
  leads: DashboardLead[];
  pagination: Pagination;
};

type DashboardSnapshot = {
  dashboardVersion: number;
  pendingLeadsCount: number;
  updatedAt: string;
  providers: Provider[];
};

type ConnectionType = "sse" | "polling";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isServiceOffered(value: unknown): value is ServiceOffered {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    typeof value.code === "string" &&
    typeof value.name === "string" &&
    typeof value.isMandatory === "boolean" &&
    typeof value.rotationOrder === "number"
  );
}

function isDashboardLead(value: unknown): value is DashboardLead {
  return (
    isRecord(value) &&
    typeof value.customerName === "string" &&
    typeof value.mobile === "string" &&
    typeof value.city === "string" &&
    typeof value.serviceName === "string" &&
    typeof value.serviceId === "number" &&
    typeof value.description === "string" &&
    typeof value.receivedAt === "string" &&
    typeof value.isMandatory === "boolean"
  );
}

function isPagination(value: unknown): value is Pagination {
  return (
    isRecord(value) &&
    typeof value.page === "number" &&
    typeof value.pageSize === "number" &&
    typeof value.total === "number" &&
    typeof value.totalPages === "number"
  );
}

function isProvider(value: unknown): value is Provider {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    typeof value.name === "string" &&
    typeof value.email === "string" &&
    typeof value.isActive === "boolean" &&
    typeof value.subscriptionStatus === "string" &&
    typeof value.monthlyQuota === "number" &&
    typeof value.quotaUsed === "number" &&
    typeof value.remainingQuota === "number" &&
    typeof value.totalLeadsReceived === "number" &&
    Array.isArray(value.servicesOffered) &&
    value.servicesOffered.every(isServiceOffered) &&
    Array.isArray(value.leads) &&
    value.leads.every(isDashboardLead) &&
    isPagination(value.pagination)
  );
}

function parseDashboardSnapshot(value: unknown): DashboardSnapshot | null {
  if (
    !isRecord(value) ||
    typeof value.dashboardVersion !== "number" ||
    typeof value.pendingLeadsCount !== "number" ||
    !isRecord(value.systemState) ||
    typeof value.systemState.updatedAt !== "string" ||
    !Array.isArray(value.providers) ||
    !value.providers.every(isProvider)
  ) {
    return null;
  }

  return {
    dashboardVersion: value.dashboardVersion,
    pendingLeadsCount: value.pendingLeadsCount,
    updatedAt: value.systemState.updatedAt,
    providers: value.providers,
  };
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function subscriptionClass(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "bg-emerald-50 text-emerald-700 ring-emerald-600/15";
    case "PENDING":
      return "bg-amber-50 text-amber-700 ring-amber-600/15";
    case "PAST_DUE":
      return "bg-rose-50 text-rose-700 ring-rose-600/15";
    default:
      return "bg-slate-100 text-slate-600 ring-slate-500/10";
  }
}

export function DashboardClient() {
  const [dashboard, setDashboard] = useState<DashboardSnapshot | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [pageSize, setPageSize] = useState(5);
  const [providerPages, setProviderPages] = useState<Record<number, number>>({});
  const [connection, setConnection] = useState<ConnectionType>("polling");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");
  const currentVersionRef = useRef<number | null>(null);
  const requestIdRef = useRef(0);
  const refreshCurrentRef = useRef<() => void>(() => {});

  const dashboardUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) {
      params.set("search", debouncedSearch);
    }
    if (serviceId) {
      params.set("serviceId", serviceId);
    }
    params.set("pageSize", String(pageSize));

    const pageOverrides = Object.entries(providerPages)
      .filter(([, page]) => page > 1)
      .sort(([left], [right]) => Number(left) - Number(right))
      .map(([providerId, page]) => `${providerId}:${page}`);
    if (pageOverrides.length > 0) {
      params.set("providerPages", pageOverrides.join(","));
    }

    return `/api/dashboard?${params.toString()}`;
  }, [debouncedSearch, pageSize, providerPages, serviceId]);

  const loadDashboard = useCallback(
    async (url: string, manualRefresh = false) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (manualRefresh) {
        setIsRefreshing(true);
      }

      try {
        const response = await fetch(url, { cache: "no-store" });
        const payload: unknown = await response.json();

        if (!response.ok) {
          const message =
            isRecord(payload) && typeof payload.error === "string"
              ? payload.error
              : "Unable to load the provider dashboard.";
          throw new Error(message);
        }

        const snapshot = parseDashboardSnapshot(payload);
        if (!snapshot) {
          throw new Error("The dashboard response was incomplete.");
        }

        if (requestId === requestIdRef.current) {
          setDashboard(snapshot);
          currentVersionRef.current = snapshot.dashboardVersion;
          setError("");
        }
      } catch (loadError) {
        if (requestId === requestIdRef.current) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load the provider dashboard.",
          );
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);

    return () => clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadDashboard(dashboardUrl);
    }, 0);

    return () => clearTimeout(timeout);
  }, [dashboardUrl, loadDashboard]);

  useEffect(() => {
    refreshCurrentRef.current = () => {
      void loadDashboard(dashboardUrl);
    };
  }, [dashboardUrl, loadDashboard]);

  useEffect(() => {
    const eventSource = new EventSource("/api/events");
    const onUpdate = () => refreshCurrentRef.current();

    eventSource.onopen = () => setConnection("sse");
    eventSource.onerror = () => setConnection("polling");
    eventSource.addEventListener("update", onUpdate);

    let pollInFlight = false;
    const versionTimer = setInterval(async () => {
      if (pollInFlight) {
        return;
      }
      pollInFlight = true;

      try {
        const response = await fetch("/api/dashboard/version", {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error("Unable to check dashboard version.");
        }

        const payload: unknown = await response.json();
        if (!isRecord(payload) || typeof payload.version !== "number") {
          throw new Error("The dashboard version response was incomplete.");
        }

        if (
          currentVersionRef.current === null ||
          payload.version !== currentVersionRef.current
        ) {
          refreshCurrentRef.current();
        }
      } catch (pollError) {
        console.error("Dashboard polling failed:", pollError);
      } finally {
        pollInFlight = false;
      }
    }, 3_000);

    return () => {
      eventSource.removeEventListener("update", onUpdate);
      eventSource.close();
      clearInterval(versionTimer);
    };
  }, []);

  const totals = useMemo(() => {
    const providers = dashboard?.providers ?? [];
    return {
      currentCycleLeads: providers.reduce(
        (total, provider) => total + provider.quotaUsed,
        0,
      ),
      remainingQuota: providers.reduce(
        (total, provider) => total + provider.remainingQuota,
        0,
      ),
    };
  }, [dashboard]);

  function changeProviderPage(providerId: number, nextPage: number) {
    setProviderPages((current) => ({ ...current, [providerId]: nextPage }));
  }

  return (
    <div className="mx-auto max-w-7xl px-5 py-9 sm:px-8 sm:py-12">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-indigo-700">
            Provider operations
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">
            Lead distribution dashboard
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Provider capacity and received enquiries, updated automatically.
          </p>
        </div>
        <div
          aria-live="polite"
          className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
            connection === "sse"
              ? "bg-emerald-50 text-emerald-700"
              : "bg-sky-50 text-sky-700"
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${
              connection === "sse" ? "bg-emerald-500" : "bg-sky-500"
            }`}
          />
          {connection === "sse" ? "Live (SSE)" : "Live (Polling)"}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void loadDashboard(dashboardUrl, true)}
            className="w-fit rounded-lg bg-white px-3 py-1.5 font-semibold text-rose-800 shadow-sm ring-1 ring-rose-200 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
          >
            Try again
          </button>
        </div>
      )}

      <section
        aria-label="Dashboard summary"
        className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
      >
        <SummaryCard
          label="Total providers"
          value={dashboard ? String(dashboard.providers.length) : "—"}
        />
        <SummaryCard
          label="Current cycle leads assigned"
          value={dashboard ? String(totals.currentCycleLeads) : "—"}
        />
        <SummaryCard
          label="Total remaining quota"
          value={dashboard ? String(totals.remainingQuota) : "—"}
        />
        <Link
          href="/test-tools"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-200 hover:bg-indigo-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Pending allocations
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-indigo-700">
            {dashboard ? dashboard.pendingLeadsCount : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Open test tools →</p>
        </Link>
        <SummaryCard
          label="Last updated"
          value={dashboard ? formatDate(dashboard.updatedAt) : "—"}
          compact
        />
      </section>

      <section
        aria-label="Dashboard controls"
        className="mt-7 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <label
            htmlFor="provider-search"
            className="text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Search leads
          </label>
          <input
            id="provider-search"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setProviderPages({});
            }}
            placeholder="Customer, mobile, or city"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
          />
        </div>

        <div className="sm:w-48">
          <label
            htmlFor="service-filter"
            className="text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Service
          </label>
          <select
            id="service-filter"
            value={serviceId}
            onChange={(event) => {
              setServiceId(event.target.value);
              setProviderPages({});
            }}
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
          >
            <option value="">All Services</option>
            <option value="1">Service 1</option>
            <option value="2">Service 2</option>
            <option value="3">Service 3</option>
          </select>
        </div>

        <div className="sm:w-36">
          <label
            htmlFor="page-size"
            className="text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Leads per provider
          </label>
          <select
            id="page-size"
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setProviderPages({});
            }}
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
          >
            <option value={5}>5</option>
            <option value={10}>10</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => void loadDashboard(dashboardUrl, true)}
          disabled={isRefreshing}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isRefreshing && (
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
            />
          )}
          Refresh
        </button>
      </section>

      {isLoading && !dashboard ? (
        <div
          role="status"
          className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500"
        >
          Loading provider dashboard…
        </div>
      ) : dashboard && dashboard.providers.length > 0 ? (
        <section
          aria-label="Provider lead assignments"
          className="mt-7 space-y-5"
        >
          {dashboard.providers.map((provider) => (
            <ProviderCard
              key={provider.id}
              provider={provider}
              onPageChange={changeProviderPage}
            />
          ))}
        </section>
      ) : (
        !error && (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              No providers found
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Seed the provider list to populate the dashboard.
            </p>
          </div>
        )
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  compact = false,
}: {
  label: string;
  value: string;
  compact?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p
        className={`mt-2 truncate font-semibold tracking-tight text-slate-950 ${
          compact ? "text-sm" : "text-2xl"
        }`}
        title={compact ? value : undefined}
      >
        {value}
      </p>
    </div>
  );
}

function ProviderCard({
  provider,
  onPageChange,
}: {
  provider: Provider;
  onPageChange: (providerId: number, page: number) => void;
}) {
  const usedPercent =
    provider.monthlyQuota > 0
      ? Math.min(
          100,
          Math.max(0, (provider.quotaUsed / provider.monthlyQuota) * 100),
        )
      : 0;
  const totalPages = Math.max(provider.pagination.totalPages, 1);
  const remainingIsZero = provider.remainingQuota === 0;

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-slate-950">
              {provider.name}
            </h2>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                provider.isActive
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {provider.isActive ? "Active" : "Inactive"}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${subscriptionClass(
                provider.subscriptionStatus,
              )}`}
            >
              {provider.subscriptionStatus.replaceAll("_", " ")}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">{provider.email}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {provider.servicesOffered.length > 0 ? (
              provider.servicesOffered.map((service) => (
                <span
                  key={service.id}
                  className="rounded-md bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700"
                >
                  {service.name}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">No services offered</span>
            )}
          </div>
        </div>

        <div className="w-full max-w-sm lg:pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">Monthly quota</span>
            <span className="font-semibold text-slate-900">
              {provider.quotaUsed} / {provider.monthlyQuota}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${provider.name} monthly quota used`}
            aria-valuemin={0}
            aria-valuemax={provider.monthlyQuota}
            aria-valuenow={Math.min(provider.quotaUsed, provider.monthlyQuota)}
            className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className={`h-full rounded-full transition-all ${
                remainingIsZero ? "bg-rose-500" : "bg-indigo-500"
              }`}
              style={{ width: `${usedPercent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-slate-100 bg-slate-100 sm:grid-cols-4">
        <ProviderMetric label="Monthly quota" value={provider.monthlyQuota} />
        <ProviderMetric label="Cycle used" value={provider.quotaUsed} />
        <ProviderMetric
          label="Remaining quota"
          value={provider.remainingQuota}
          valueClassName={remainingIsZero ? "text-rose-700" : "text-slate-950"}
        />
        <ProviderMetric
          label="Total leads received"
          value={provider.totalLeadsReceived}
        />
      </div>

      <div className="px-5 py-5 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Received leads</h3>
          <p className="text-xs text-slate-500">
            {provider.pagination.total} total matching{" "}
            {provider.pagination.total === 1 ? "lead" : "leads"}
          </p>
        </div>

        {provider.leads.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
            No leads match these filters.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Mobile
                  </th>
                  <th scope="col" className="px-4 py-3">
                    City
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Service
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Requirement
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Date received
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Assignment
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {provider.leads.map((lead, index) => (
                  <tr
                    key={`${lead.serviceId}-${lead.mobile}-${lead.receivedAt}-${index}`}
                    className="text-slate-700"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {lead.customerName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{lead.mobile}</td>
                    <td className="whitespace-nowrap px-4 py-3">{lead.city}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {lead.serviceName}
                    </td>
                    <td
                      className="max-w-xs truncate px-4 py-3"
                      title={lead.description}
                    >
                      {lead.description}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatDate(lead.receivedAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          lead.isMandatory
                            ? "bg-violet-50 text-violet-700"
                            : "bg-sky-50 text-sky-700"
                        }`}
                      >
                        {lead.isMandatory ? "Mandatory" : "Rotating"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-slate-500">
            Page {provider.pagination.page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                onPageChange(provider.id, provider.pagination.page - 1)
              }
              disabled={provider.pagination.page <= 1}
              className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() =>
                onPageChange(provider.id, provider.pagination.page + 1)
              }
              disabled={provider.pagination.page >= totalPages}
              className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function ProviderMetric({
  label,
  value,
  valueClassName = "text-slate-950",
}: {
  label: string;
  value: number;
  valueClassName?: string;
}) {
  return (
    <div className="min-w-0 bg-white px-4 py-3.5">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${valueClassName}`}>{value}</p>
    </div>
  );
}
