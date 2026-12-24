# Frontend State & Zustand Conventions

Authoritative rules for client state management in `frontend/`. Apply every rule below when creating, editing, or reviewing a Zustand store or deciding where new frontend state lives.

## State Ownership Boundary

Place every piece of state in its owning layer before reaching for Zustand:

| State kind | Owner | Examples |
|---|---|---|
| Server / API data & auth identity | **TanStack Query** (`src/hooks/`) | Templates, batches, stock, `useCurrentUser()`, permissions (`canEditCatalog`, `canOperateCustody`, `allowedCustodianIds`) |
| Shareable / reload-safe view state | **TanStack Router** (`validateSearch`) | Page, search query, status filters, active tab, sort |
| Form inputs & validation | **React Hook Form + Zod** (`src/schema/`) | Create/edit sheets, dialogs |
| Global or cross-route client state | **Zustand** (`src/stores/` or `src/features/<feature>/stores/`) | `selectedCustodianId`, cross-page workflow drafts (`allocatePrefill`), bulk-selection carts, layout/table preferences |
| Single-component ephemeral UI | React `useState` | Dialog/popover open state, local hover/expand toggles |

Keep store files pure client state — keep TanStack Query hooks out of `src/stores/`. Compose a store selector with a Query hook inside `src/hooks/` (e.g., `useActiveCustodianId` in `src/hooks/auth.ts`) rather than copying query results into a store.

## Store Placement & Granularity

- **Small domain stores**: Create one focused store per domain rather than a monolithic root store.
  - Cross-cutting app state → `src/stores/<domain>-store.ts` (reference: `src/stores/workspace-store.ts`).
  - Feature-scoped cross-component state → `src/features/<feature>/stores/<name>-store.ts`.
- **Slices**: Only combine slices in a single store when multiple domains require atomic cross-domain state transitions.
- **Multi-instance widget state**: When a complex component can mount multiple independent instances at once, create the store with `createStore` from `zustand/vanilla` inside a `useRef` and provide it via React Context instead of a module singleton.

## Store Structure & Selectors

- **Keep stores flat by default**: Export `useXxxStore` directly with flat state fields and flat actions (`selectCustodian`, `consumeAllocatePrefill`, `reset`). Only add a nested `actions: {}` namespace or private store + custom selector wrappers when a large store has many consumers grabbing several actions at once.
- **Always pass an atomic selector at call sites**: Subscribe to one primitive or action per call (`useWorkspaceStore((s) => s.allocatePrefill)`). Wrap any selector returning an object or array in `useShallow` from `zustand/react/shallow`.
- **Domain-intent actions**: Name actions after domain events (`selectCustodian`, `consumeAllocatePrefill`) and enforce invariants inside the action (e.g., switching custodian clears custodian-scoped drafts).
- **Derive instead of storing**: Compute derived flags/counts inside selectors or thin composition hooks rather than storing redundant fields.

## Middleware

Keep middleware minimal — add only what the store actually uses:

- **`persist`** (only for durable UI preferences):
  - Namespace keys with `qlac.<domain>` (e.g., `qlac.workspace`).
  - Pass `storage: safeLocalStorage` from `src/stores/storage.ts` so restricted-storage browsers and Vitest's Node environment work cleanly.
  - Always define `version` (starting at `1`) and add `migrate` on breaking schema changes.
  - Always define `partialize` to whitelist **only** durable preference fields — exclude functions, transient drafts, auth tokens, and server data.
- **`devtools`**: Add only on complex stores that benefit from Redux DevTools inspection (`devtools(..., { name: '<Domain>Store', enabled: import.meta.env.DEV })`, placed outside `persist`).
- **`immer`**: Add innermost only for deeply nested editor/tree state; use plain object spreads for flat stores.

## Session Lifecycle & Reset

Zustand stores live outside the React tree and survive component unmounts.

- Every store exposes `reset()` restoring initial state.
- Call `useXxxStore.getState().reset()` inside `useLogout` in `src/hooks/auth.ts` alongside `queryClient.clear()` so drafts and workspace selections never leak across sessions (introduce a small reset registry once there are 3+ stores).
- `useLanguageStore` is the exception: the language belongs to the browser, not the session, so logout keeps it and the sign-in screen stays in the chosen language.

## Testing (Vitest)

- Co-locate store unit tests in `__tests__/<store-name>.test.ts` (runs under `pnpm test:logic`, Node environment — no DOM/React mount required).
- Test via `useXxxStore.getState()` directly; call `useXxxStore.getState().reset()` in `beforeEach`.

## Store Completion Checklist

Before finishing any store addition or edit, verify all items:
- [ ] State belongs to client/UI domain (no duplicated TanStack Query data, auth claims, or URL filter params) and the store file imports no Query hooks.
- [ ] Every component call site uses an atomic selector (`useShallow` for multi-field selectors) — no bare `useXxxStore()`.
- [ ] If `persist` is used: `qlac.<domain>` key, `version`, `storage: safeLocalStorage`, and explicit `partialize` allowlist.
- [ ] `reset()` implemented and wired into `useLogout` in `src/hooks/auth.ts`.
- [ ] Unit tests cover state transitions, invariants, and `reset()`.
