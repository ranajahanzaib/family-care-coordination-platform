# Contributing

Bug reports, documentation improvements and code contributions are welcome. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development

Install Node.js 22.13 or newer and pnpm 10, then run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The development server uses fictional data and local SQLite storage. See the [README](README.md) for configuration and deployment details.

## Before submitting a change

Run the checks relevant to the change.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Add tests for changes to scheduling, authorization and data handling. Keep pull requests focused and describe any changes to behavior or migrations. Use conventional commit messages where practical.

## Issues

Include reproduction steps and relevant environment details when reporting a bug. Remove personal information and credentials from logs and screenshots. Report vulnerabilities through the process in [SECURITY.md](.github/SECURITY.md).
