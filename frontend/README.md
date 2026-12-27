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

## Source layout

Layers mirror the server's modules (`Catalog`, `Custody`):

```
src/
  api/        HTTP access: client.ts (transport + error mapping), catalog.ts, custody.ts
  hooks/      TanStack Query hooks per server module (queries + mutations with invalidation)
  types/      api.ts (response envelope), catalog.ts, custody.ts — per server module
  utils/      pure helpers (csv, pagination, serial-range, date, format, cn)
  i18n/       translate.ts (useTranslate, translate), trans.tsx, en.ts (English dictionary)
  reference-data.ts  static packaging units, serial schemas, and custodians (printers come from /catalog/printers)
  features/   one folder per screen family; unit tests co-located in __tests__/
  components/ ui/ (shadcn primitives), shared/, layout/
  stores/     Zustand client-state stores (see ZUSTAND.md)
```

## Languages

The interface is in Vietnamese (default) and English. The switch is in the header and on the sign-in screen, and the choice is kept in the browser under `qlac.language`.

- The Vietnamese text is the key: `tr('Lập phiếu cấp phát')` in components (`const tr = useTranslate()`), `translate(...)` outside React.
- Every key needs an English entry in `src/i18n/en.ts`; a missing one fails `tsc`.
- Values use named placeholders: `tr('Đã xóa lô in #{id}.', { id })`. Use `<Trans>` when a value is an element.
- For an English plural, give `{ one, other }` and name the number `count`.
- When one Vietnamese text needs two English ones, add a context suffix, which is never shown: `'Từ chối|status'`.
- Constants outside components hold keys (`PlainMessageKey`) and are translated where they are rendered.

## Commands

```bash
pnpm run dev      # Vite dev server
pnpm run build    # tsc -b && vite build
pnpm run lint     # eslint
pnpm run preview  # serve the production build
```
