# Default Person

A private, non-clinical family care coordination workspace for families sharing caregiving responsibilities.

![Family dashboard showing the weekly calendar, care distribution and items needing attention](docs/screenshots/overview.png)

## Explore the workspace

The local demo opens a fictional family circle. The dashboard brings scheduled care, coverage gaps and caregiver capacity together. Members can manage recurring responsibilities, review swaps and plan respite coverage.

| Shared calendar                                | Workload and capacity                          |
| ---------------------------------------------- | ---------------------------------------------- |
| [View calendar](docs/screenshots/calendar.png) | [View capacity](docs/screenshots/capacity.png) |

Screenshots show the running local demo with fictional data.

## Local development

Use Node.js 22.13 or newer and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the localhost address printed by Vite, normally http://localhost:3000. The development server creates an isolated fictional circle on first visit. Data persists in `.local/dev.sqlite`. The local API listens on port 43179. Local sign-in links are displayed in the browser for testing. No local email is sent. Delete the local database only when its data is no longer needed.

```sh
pnpm test
pnpm lint
pnpm typecheck
pnpm build
```

For browser tests, install Playwright's Chromium and run `pnpm test:e2e`. The test configuration expects the development server on port 3000. See [architecture and verification status](docs/architecture.md) for implementation details and remaining production checks.

## Architecture

React and Vite serve the interface. Hono handles versioned HTTP endpoints shared by the Cloudflare Worker and a Node SQLite development adapter. Better Auth handles magic-link sign-in through Drizzle. Tailwind CSS, shadcn-style primitives, Lucide, Recharts and FullCalendar support the interface. D1 stores circle-scoped records, sessions, assignment events and notification state. Cloudflare scheduled events generate recurring shifts and process coverage reminders and opted-in digests. Recurrence uses IANA zones and Temporal for local-time arithmetic. The SQL migrations live in `migrations/`.

The local adapter is for development and tests. Cloudflare runtime behavior must be verified separately before deployment.

## Cloudflare deployment

Create a D1 database and replace the example database ID in `cloudflare.config.ts` and `wrangler.jsonc` with its ID. The latter is provided for D1 migration commands. Apply migrations to the intended database before deploying.

```sh
pnpm exec wrangler d1 migrations apply default-person --remote --config wrangler.jsonc
pnpm run deploy
```

Configure `AUTH_SECRET` with a high-entropy secret of at least 32 characters, along with `EMAIL_API_KEY` and `EMAIL_FROM` as Worker secrets for the Resend email integration. Use a verified sender. The Worker defaults to production mode and disables the demo sign-in endpoint. Configure a custom domain and HTTPS before inviting real families. Deployment requires a Cloudflare account and appropriate permissions. Free-tier quotas and email provider limits apply.

## Backup and recovery

Export D1 using the Cloudflare CLI or dashboard and store the export encrypted with restricted access. Test restoration into a separate database before changing production bindings. Protect local SQLite files and backups as private family data.

## Security and scope

The API checks circle membership and restricts administrative actions. Sessions and expiring magic links use hashed tokens. The application avoids clinical records and exact birth dates. Invitation links should be shared privately. This software does not provide emergency monitoring or clinical advice.

This implementation requires further production hardening. In particular, verify deployment and email delivery, complete the accessibility and security review, and extend workflow coverage before handling real family data. See `docs/architecture.md` for current limitations.

## Contributing and license

Contributions are welcome. See [Contributing](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately using the [security policy](.github/SECURITY.md).

The project is available under the [MIT License](LICENSE).
