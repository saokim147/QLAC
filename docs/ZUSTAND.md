# Frontend State & Zustand Conventions

Authoritative rules for client state management in `frontend/`. Apply every rule below when creating, editing, or reviewing a Zustand store or deciding where new frontend state lives.

## State Ownership Boundary

Place every piece of state in its owning layer before reaching for Zustand:

| State kind | Owner | Examples |
|---|---|---|
| Server / API data & auth identity | **TanStack Query** (`src/hooks/`) | Templates, batches, stock, `useCurrentUser()`, `permissions`, `viewableCustodianIds` |
| Shareable / reload-safe view state | **TanStack Router** (`validateSearch`) | Page, search query, status filters, active tab, sort |
| Form inputs & validation | **React Hook Form + Zod** (`src/schema/`) | Create/edit sheets, dialogs |
| Global or cross-route client state | **Zustand** (`src/stores/` or `src/features/<feature>/stores/`) | `selectedCustodianId`, cross-page workflow drafts (`allocatePrefill`), bulk-selection carts, layout/table preferences |
| Single-component ephemeral UI | React `useState` | Dialog/popover open state, local hover/expand toggles |

Keep TanStack Query as the single source of truth for server entities and auth claims; compose Query hooks with Zustand selectors in thin hooks (e.g., resolving `selectedCustodianId` against `viewableCustodianIds`) rather than copying query results into stores.

## Store Placement & Granularity

- **Small domain stores**: Create one focused store per domain rather than a monolithic root store.
  - Cross-cutting app state → `src/stores/<domain>-store.ts` (reference: `src/stores/workspace-store.ts`).
  - Feature-scoped cross-component state → `src/features/<feature>/stores/<name>-store.ts`.
- **Slices**: Only combine slices in a single store when multiple domains require atomic cross-domain state transitions.
- **Multi-instance widget state**: When a complex component can mount multiple independent instances at once, create the store with `createStore` from `zustand/vanilla` inside a `useRef` and provide it via React Context instead of a module singleton.

## Store Structure & Selectors

- **Keep raw store hooks module-private**: Define `const useXxxStore = create<XxxState>()(...)` privately. Export:
  1. **Atomic selector hooks** returning one primitive or stable reference (`useSelectedCustodianId`, `useAllocatePrefill`).
  2. **A single `useXxxActions` hook** returning the immutable `actions` object so action-only consumers never re-render on state updates.
  3. **An imperative handle** (`export const xxxStore = useXxxStore`) for non-React callers (logout, router guards) and Vitest unit tests.
- **Multi-value selectors**: Wrap any selector returning an object or array in `useShallow` from `zustand/react/shallow`.
- **Domain-intent actions**: Name actions after domain events (`selectCustodian`, `consumeAllocatePrefill`) and enforce invariants inside the action (e.g., switching custodian clears custodian-scoped drafts).
- **Derive instead of storing**: Compute derived flags/counts inside selectors or thin composition hooks rather than storing redundant fields.

## Middleware Order & Configuration

Apply middleware in this exact outer-to-inner order: `devtools(persist((set, get) => ..., persistOpts), devtoolsOpts)` (add `immer` innermost only for deeply nested editor/tree state; use plain object updates for flat stores).

- **`devtools`**:
  - Always set `{ name: '<Domain>Store', enabled: import.meta.env.DEV }`.
  - Pass an explicit action label as the 3rd argument to every `set` call: `set(next, false, 'workspace/selectCustodian')`.
- **`persist`** (only for durable UI preferences):
  - Namespace keys with `qlac.<domain>` (e.g., `qlac.workspace`).
  - Pass `storage: createSafeLocalStorage()` from `src/stores/storage.ts` so restricted-storage browsers and Vitest's Node environment work without errors or stderr warnings.
  - Always define `version` (starting at `1`) and add `migrate` on any breaking schema change.
  - Always define `partialize` to whitelist **only** durable preference fields — exclude `actions`, transient drafts, auth tokens, and server data.

## Session Lifecycle & Reset Registry

Zustand stores live outside the React tree and survive component unmounts.

- Every store **must** expose `actions.reset()` restoring `initialState`.
- Every store **must** register its reset callback at module load via `registerStoreReset` from `src/stores/reset-registry.ts`.
- `useLogout` in `src/hooks/auth.ts` calls `resetAllStores()` alongside `queryClient.clear()` so drafts and workspace selections never leak across sessions.
- `useLanguageStore`, `useLayoutStore` and `useThemeStore` are the exceptions: the language, the hidden sidebar and the light or dark mode belong to the browser, not the session, so logout keeps them. The sign-in screen stays in the chosen language and mode.

## Testing (Vitest)

- Co-locate store unit tests in `__tests__/<store-name>.test.ts` (runs under `pnpm test:logic`, Node environment — no DOM/React mount required).
- Test via `xxxStore.getState()` directly; call `xxxStore.getState().actions.reset()` in `beforeEach`.
- Use `createSafeLocalStorage()` on persisted stores so `xxxStore.persist` is active and testable under Vitest's Node environment without `window.localStorage`.

## Store Completion Checklist

Before finishing any store addition or edit, verify all items:
- [ ] State belongs to client/UI domain (no duplicated TanStack Query data, auth claims, or URL filter params).
- [ ] Raw store hook is private; components consume atomic selectors (`useShallow` for multi-field selectors) and `useXxxActions`.
- [ ] `devtools` has a store `name`, `enabled: import.meta.env.DEV`, and action labels on every `set()`.
- [ ] If `persist` is used: `qlac.<domain>` key, `version`, and explicit `partialize` allowlist.
- [ ] `actions.reset()` implemented and registered with `registerStoreReset`.
- [ ] Unit tests cover state transitions, invariants, and `reset()`.
