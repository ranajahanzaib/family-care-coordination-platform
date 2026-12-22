# Architecture and implementation status

The browser uses the versioned `/api/v1` API. The generated API description is available at `/api/v1/openapi.json`. Circle-scoped operations use `/api/v1/c/:circle/:domain` and the workspace endpoint. The API checks membership and roles before accessing circle records.

The Worker and local adapter share the same Hono handler. The development adapter implements the D1 operations used by the application with Node SQLite. Migrations run in filename order locally. Cloudflare Cron Triggers run generation, escalation, notification delivery and digest processing.

## Coordination

Recurring schedules retain an IANA time zone and use Temporal for local-time arithmetic. Individual moved occurrences are recorded as exceptions. Multi-caregiver shifts track individual assignments. Swap requests retain the original assignment until acceptance. Respite requests retain a snapshot of shifts requiring replacement coverage.

Escalation policies define ordered stages, optional contact chains and category overrides. Escalation events and notifications use uniqueness constraints to reduce repeated delivery. Weekly digest snapshots and delivery attempts are stored separately. Notification email respects configured quiet hours. Demo circles do not send real email.

## Stack

React, TypeScript, Vite, Tailwind CSS, shadcn-style primitives, Lucide, Recharts and FullCalendar form the interface. Hono runs on Cloudflare Workers with D1 and Cron Triggers. Better Auth uses the Drizzle D1 adapter for magic-link sign-in. Direct SQL handles transactional operations. Zod validates requests. Queues are not currently used.

## Verification and remaining work

Vitest covers authentication, circle isolation, claims, staffing, swaps, escalation deduplication, digest windows and recurrence across daylight saving. Playwright covers representative navigation, mobile layout, keyboard dismissal and automated accessibility checks.

The full production acceptance criteria have not been verified. Remaining work includes broader end-to-end coverage, complete accessibility review, Cloudflare runtime and deployment verification, security review, richer recurrence metadata and exception editing, and more comprehensive audit and delivery testing. The application should be reviewed before processing real family data.
