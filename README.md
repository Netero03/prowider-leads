# Prowider Lead Distribution System

Prowider is a full-stack lead intake and distribution demo. Customers submit a service enquiry without an account; PostgreSQL-backed allocation assigns eligible providers, tracks quota and notifications, and exposes changes on a live provider dashboard. Admin-only test tools exercise failure recovery and payment webhooks.

**Live Vercel demo:** [prowider-leads-black.vercel.app](https://prowider-leads-black.vercel.app/)

**GitHub repository:** [Netero03/prowider-leads](https://github.com/Netero03/prowider-leads)

## Stack

- Next.js App Router, React, TypeScript, Tailwind CSS
- Prisma ORM 7 with `@prisma/adapter-pg`
- PostgreSQL on Supabase
- HMAC-SHA256 signed payment-webhook simulation and HTTP-only admin sessions

## Local setup

### Requirements

- Node.js 20 or newer and npm
- A Supabase PostgreSQL project

### Install and configure

```bash
npm install
```

Copy `.env.example` to `.env.local` and set the values:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string used by the Prisma runtime client. Use the Supabase connection suitable for the application/runtime. |
| `DIRECT_URL` | Direct PostgreSQL connection used by Prisma CLI schema operations. |
| `WEBHOOK_SECRET` | Private HMAC-SHA256 signing key for payment webhooks and the server-side simulator. |
| `ADMIN_EMAIL` | Admin login email. |
| `ADMIN_PASSWORD` | Admin login password. |
| `SESSION_SECRET` | Private signing key for admin session tokens. |

Use long, unique random values for `WEBHOOK_SECRET` and `SESSION_SECRET`; never commit `.env.local` or expose these values to client-side code.

Push the schema and create the initial services/providers:

```bash
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
```

`prisma/seed.ts` is idempotent and loads `.env.local` and `.env` before dynamically importing Prisma, so the direct `tsx` command receives `DATABASE_URL`. Re-running it does not delete leads or assignments and preserves providers' current quota usage, activity, and subscription state.

Start the application:

```bash
npm run dev
```

Open `http://localhost:3000`. The customer form is at `/request-service`, the public provider dashboard at `/dashboard`, and the admin panel at `/test-tools`.

## Reviewer access

- **Test tools:** [https://prowider-leads-black.vercel.app/test-tools](https://prowider-leads-black.vercel.app/test-tools)
- Configure a dedicated reviewer/demo admin account using the deployment's `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables.
- The actual reviewer email and password are not published in this public repository. The repository owner should provide them directly to reviewers through a private channel; do not copy credentials into this README or commit them.

## Deployment

### Vercel + Supabase

1. Create a Supabase PostgreSQL project and configure `DATABASE_URL` and `DIRECT_URL` using the connection strings appropriate to the runtime and schema operations.
2. Import the repository into Vercel and add all six variables listed above to the project environment for the deployment environments you use.
3. Use `npx prisma generate && npm run build` as the Vercel build command so the Prisma 7 client is generated before Next.js builds.
4. Apply the schema with `npx prisma db push` from a trusted deployment workflow or local environment with `DIRECT_URL` configured. Run `npx tsx prisma/seed.ts` once to initialize the demo data; the seed can safely be re-run.
5. Deploy and confirm the live demo and reviewer access URLs above.

Keep both database connection strings and all admin/webhook secrets server-side. Do not prefix them with `NEXT_PUBLIC_`.

### Optional Render Web Service

- **Build command:** `npm ci && npx prisma generate && npm run build`
- **Start command:** `npm run start`
- Configure the same six environment variables in the Render service. Push the schema and seed the database separately as described above.

## Application routes

- `/` - project overview and service allocation rules
- `/request-service` - public customer enquiry form
- `/dashboard` - public provider dashboard with live updates
- `/test-tools` - admin login and test/recovery controls

The test-tools page presents an admin login when no valid session exists. Its APIs (and subscription creation) require the signed admin session.

## API reference

All JSON request bodies use `Content-Type: application/json`. Admin-protected routes require the `prowider_admin_session` HTTP-only cookie established by login. `GET /api/dashboard` and `GET /api/leads` are intentionally public for evaluation.

| Endpoint | Auth | Request | Success response | Other relevant statuses |
| --- | --- | --- | --- | --- |
| `POST /api/auth/login` | Public | `{ "email": "...", "password": "..." }` | `200` `{ authenticated, email }`; sets the session cookie | `400` invalid body, `401` invalid credentials, `500` missing server configuration |
| `POST /api/auth/logout` | Public | No body | `200` `{ authenticated: false }`; expires the cookie | - |
| `GET /api/auth/me` | Public | No body | `200` `{ authenticated: true, email }` or `{ authenticated: false }` | - |
| `POST /api/leads` | Public | `{ customerName, mobile, city, serviceId, description }` | `201` allocated lead and assignments, or `202` saved pending lead | `400` validation, `409` duplicate mobile/service, `500` unexpected error |
| `GET /api/leads` | Public | Optional `status` and `limit` query parameters | `200` `{ leads: [...] }` including service and assignments | `400` invalid status/limit, `500` query failure |
| `GET /api/dashboard` | Public | Optional `search`, `serviceId`, `page`, `pageSize`, `providerPages` | `200` version, system state, services, all providers and paged assigned leads | `400` invalid query, `500` database error |
| `GET /api/dashboard/version` | Public | No body | `200` `{ version, updatedAt, pendingLeadsCount }` | `500` database error |
| `GET /api/events` | Public | No body | `200` Server-Sent Events (`update`, heartbeat comments; stream closes after about 50 seconds) | Connection errors close the stream; EventSource reconnects |
| `POST /api/subscribe` | Admin | `{ providerId, amountInr? }` (`amountInr` defaults to 999 INR) | `201` pending payment id, gateway reference, provider and suggested event id | `400` invalid body, `401` unauthenticated, `404` provider missing, `500` database error |
| `POST /api/webhook/payment-success` | HMAC signature | Signed raw JSON: `{ eventId, paymentId?, gatewayRef?, providerId?, eventType, timestamp? }` | `200` processed or duplicate event details | `400` invalid JSON/schema, `401` invalid signature, `404` payment missing, `500` persistence error |
| `GET /api/test-tools/overview` | Admin | No body | `200` system state, providers, pending leads, notifications, payments, payment events | `401` unauthenticated, `500` query error |
| `PATCH /api/test-tools/provider/{id}` | Admin | `{ "isActive": true }` | `200` updated provider | `400` invalid id/body, `401` unauthenticated, `404` missing provider, `500` database error |
| `PATCH /api/test-tools/settings` | Admin | `{ "simulateNotificationFailure": true }` | `200` updated system state | `400` invalid body, `401` unauthenticated, `500` database error |
| `POST /api/test-tools/leads/{id}/retry` | Admin | No body | `200` updated lead and allocation/notification result | `400` invalid id, `401` unauthenticated, `404` missing lead, `409` lead is not pending, `500` error |
| `POST /api/test-tools/notifications/{id}/retry` | Admin | Empty body or `{ "forceSuccess": true }` | `200` updated notification log | `400` invalid id/body, `401` unauthenticated, `500` retry error |
| `POST /api/test-tools/notifications/retry-failed` | Admin | No body | `200` attempted/succeeded/failed counts and per-log results | `401` unauthenticated, `500` query error |
| `POST /api/test-tools/webhook-sim` | Admin | `{ action: "success" \| "failed" \| "duplicate" \| "invalid_signature", providerId, paymentId?, eventId? }` | `200` simulator result containing inner `webhookStatus`, body and replay identifiers | `400` invalid request, `401` unauthenticated, `500` signing/configuration error, `502` internal webhook request failure |

`POST /api/test-tools/webhook-sim` returns its own HTTP status separately from `webhookStatus`: the invalid-signature case is a successful simulator request whose inner webhook result is HTTP `401`.

## Database design

Prisma models and main relationships:

- `Service` defines allocation counts and a persistent round-robin cursor; it has provider mappings and leads.
- `ProviderService` joins providers to services and records mandatory membership or rotation order.
- `Provider` stores activity, subscription lifecycle, monthly quota and current-cycle usage.
- `Lead` belongs to one service and stores normalized mobile, allocation status, pending reason and timestamps.
- `LeadAssignment` joins a lead to a provider and records whether the assignment is mandatory.
- `NotificationLog` tracks email delivery attempts for an assignment.
- `Payment` belongs to a provider; `PaymentEvent` stores webhook idempotency and audit information.
- `SystemState` stores the dashboard version and persistent notification-failure simulation toggle.

Important database constraints:

- `Lead @@unique([mobile, serviceId])` prevents repeat enquiries for the same normalized mobile and service while allowing that mobile to request a different service.
- `ProviderService @@unique([serviceId, providerId])` prevents duplicate service mappings.
- `LeadAssignment @@unique([leadId, providerId])` prevents duplicate provider assignment to a lead.
- `NotificationLog @@unique([assignmentId, channel])` ensures one log per assignment/channel.
- `Payment.gatewayRef` and `PaymentEvent.eventId` are unique.

The schema is managed with Prisma 7's `prisma-client` generator and `prisma.config.ts`; the connection URL is not embedded in `schema.prisma`.

## Lead distribution and concurrency

The seeded rules allocate exactly three distinct providers per eligible lead:

| Service | Mandatory providers | Rotating providers | Per-lead allocation |
| --- | --- | --- | --- |
| Service 1 | Provider 1 | Providers 2, 3, 4 | 1 mandatory + 2 rotating |
| Service 2 | Provider 5 | Providers 6, 7, 8 | 1 mandatory + 2 rotating |
| Service 3 | Providers 1, 4 | Providers 2, 3, 5, 6, 7, 8 | 2 mandatory + 1 rotating |

Allocation runs in a PostgreSQL transaction using `SELECT ... FOR UPDATE` row locks. It locks the lead row, then the service row to serialize cursor updates, then all candidate provider rows in ascending provider ID order to avoid lock-order deadlocks. Rotating candidates are considered in their configured order starting at the persisted `rotationCursor`; after selection, the cursor advances past the last selected rotating provider.

Mandatory providers must be active and have quota available. The allocator also requires enough eligible rotating providers. If any requirement is unmet, it saves the lead as `PENDING_ALLOCATION` with a reason and allocates nobody. On success, each quota increment is a conditional database update (`quotaUsed < monthlyQuota`); a failed conditional update aborts the transaction. Assignments, cursor advancement, lead status, and dashboard version commit together.

The dashboard combines Server-Sent Events with database version polling. Each event-stream instance polls `SystemState.dashboardVersion` every 1.5 seconds, so notifications work across serverless instances without relying on process-local memory. The stream emits 15-second heartbeats, closes after about 50 seconds, and lets `EventSource` reconnect. A lightweight dashboard polling fallback also checks the database version.

## Webhook security and idempotency

The webhook validates an HMAC-SHA256 signature over the exact raw request body using `WEBHOOK_SECRET`. Signature comparison uses `timingSafeEqual`; invalid signatures are recorded as audit events and do not alter payment or provider quota state.

The admin-only simulator runs server-side, signs requests there, and proxies them to the webhook route. `WEBHOOK_SECRET` is never included in browser code or returned to the browser. The unique `PaymentEvent.eventId` constraint and transaction-level duplicate check make event replay idempotent. A separate payment-status guard prevents a second successful event from resetting an already-settled provider cycle. Successful settlement resets the provider's cycle quota but keeps historical lead assignments.

## Error handling and recovery

Lead allocation commits before notification delivery begins, so a notification failure cannot roll back a lead or quota assignment. Each email attempt is upserted using the unique assignment/channel key; failures update the same log and increment attempts. Admin tools can retry individual failed notifications or all failed logs without creating new `LeadAssignment` records.

Pending allocations remain stored with a specific reason and can be retried after provider availability or quota is restored. The notification-failure simulation is persisted in `SystemState`, making recovery behavior reproducible across restarts.

## Assumptions and demo boundaries

- A service choice is required on the enquiry form. If assignment wording elsewhere suggests submitting “without selecting any Service,” this implementation treats that as a conflict with the required service-specific distribution and database uniqueness rules; no default service is silently selected.
- `/dashboard` and public lead submission are unauthenticated for evaluation. `/test-tools` actions and `POST /api/subscribe` require the environment-configured admin credentials and signed session.
- Email delivery is represented by notification logs and a controllable success/failure simulation; no external SMTP provider is configured.
- The payment endpoints demonstrate signed webhook processing and subscription-cycle behavior; they do not integrate a real payment gateway.
- The system seeds eight providers and three services for the assignment demo. Extend the validation bounds and service configuration deliberately if expanding that catalog.
