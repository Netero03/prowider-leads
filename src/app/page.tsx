import Link from "next/link";

const serviceRules = [
  {
    service: "Service 1",
    mandatory: "Provider 1",
    rotating: "2 of Providers 2, 3, 4",
    allocation: "1 mandatory + 2 rotating",
  },
  {
    service: "Service 2",
    mandatory: "Provider 5",
    rotating: "2 of Providers 6, 7, 8",
    allocation: "1 mandatory + 2 rotating",
  },
  {
    service: "Service 3",
    mandatory: "Providers 1 and 4",
    rotating: "1 of Providers 2, 3, 5, 6, 7, 8",
    allocation: "2 mandatory + 1 rotating",
  },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-12 text-white shadow-xl shadow-slate-900/10 sm:px-12 sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-32 size-96 rounded-full bg-indigo-500/20 blur-3xl"
        />
        <div className="relative max-w-3xl">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            Lead distribution, made clear
          </p>
          <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-6xl">
            The right enquiry.
            <span className="block text-indigo-300">The right providers.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
            Tell us what you need. Prowider routes every enquiry to its
            mandatory providers and a fair, quota-aware rotating team.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/request-service"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-indigo-500 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-400 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              Request a service
              <span aria-hidden="true" className="ml-2">
                →
              </span>
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/20 px-5 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              View dashboard
            </Link>
            <Link
              href="/test-tools"
              className="inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              Open test tools
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="allocation-heading" className="mt-12">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-indigo-700">
              How distribution works
            </p>
            <h2
              id="allocation-heading"
              className="mt-1 text-2xl font-semibold tracking-tight text-slate-950"
            >
              A predictable team for every service
            </h2>
          </div>
          <p className="text-sm text-slate-500">
            Rotating providers are selected fairly and within their monthly quota.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-4">
                    Service
                  </th>
                  <th scope="col" className="px-5 py-4">
                    Mandatory providers
                  </th>
                  <th scope="col" className="px-5 py-4">
                    Rotating selection
                  </th>
                  <th scope="col" className="px-5 py-4">
                    Per enquiry
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {serviceRules.map((rule) => (
                  <tr key={rule.service} className="text-slate-700">
                    <th
                      scope="row"
                      className="whitespace-nowrap px-5 py-4 font-semibold text-slate-950"
                    >
                      {rule.service}
                    </th>
                    <td className="px-5 py-4">{rule.mandatory}</td>
                    <td className="px-5 py-4">{rule.rotating}</td>
                    <td className="whitespace-nowrap px-5 py-4">
                      {rule.allocation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
