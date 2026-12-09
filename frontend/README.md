# Frontend

React 19 SPA styled with Tailwind CSS 4 (via `@tailwindcss/vite`), built with Vite and TypeScript.

- Node `^20.19.0 || >=22.13.0`
- pnpm `12.18.0` (via the `packageManager` field — corepack picks it up)

## Development

The Vite dev server proxies `/api/*` to the API using the `SERVER_HTTPS` / `SERVER_HTTP` environment variables that Aspire injects from the AppHost's `WithReference(server)` wiring.

```bash
pnpm install
SERVER_HTTP=http://localhost:5461 pnpm run dev
```

When run through `aspire run` from the repo root, no manual env vars are needed.

## Commands

```bash
pnpm run dev      # Vite dev server
pnpm run build    # tsc -b && vite build
pnpm run lint     # eslint
pnpm run preview  # serve the production build
```
