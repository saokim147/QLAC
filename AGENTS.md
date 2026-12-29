# Repository Guidelines

## Project Overview
QLAC is an insurance certificate/print management system: a .NET 10 modular-monolith minimal API (`QLAC.Server`) orchestrated by .NET Aspire (`QLAC.AppHost`), with a React 19 + Vite + TypeScript frontend (`frontend/`) served from the server's `wwwroot` at publish time. Domain: certificate templates (ownership scope, tracking modes, serial schemas), print batches with serial ranges, printers, packaging units.

## Architecture & Data Flow
- **Aspire AppHost** boots two resources: the server project and a Vite app (pnpm). Dev dashboard at `qlac.dev.localhost` (HTTPS 17017). `aspire publish` instead describes the AWS demo (`DeploymentStack.cs`): a Docker Compose file with Traefik, the server (frontend inside), Keycloak, PostgreSQL and Redis.
- **Modular monolith**: feature modules live in `QLAC.Server/Modules/<Module>/`; shared helpers in two class libraries: `QLAC.BuildingBlocks.Core` (`Endpoint/`, `Http/`, `Pagination/` — ASP.NET Core + EF Core only) and `QLAC.BuildingBlocks` (`Auth/`, `Storage/` — references Core). Currently three modules: `Modules/Catalog/`, `Modules/Custody/`, `Modules/Identity/` (BFF auth endpoints + Keycloak token lifecycle; sessions live in Redis through `RedisTicketStore`, the cookie holds only an encrypted session id; user admin at `/admin/users` (list/detail, plus `PUT /admin/users/{id}/roles` for business roles — `admin` is never assignable — and `/custodian` for the unit) via the Keycloak Admin API as the `qlac-admin-api` service account (Keycloak 26.6+ needs the `kc-admin-api` default client scope on it, which `KeycloakDevelopmentReconciler` ensures); the role matrix — which permissions each role holds — is edited at `/admin/roles`, stored by `IdentityDbContext` and served from memory by `DatabaseRoleMatrixSource`, which must be reloaded after a save; `DefaultAdminBootstrapper` ensures the `admin` realm role and a default admin at startup; middleware stays in `QLAC.BuildingBlocks/Auth/`). Roles decide what an actor may do, and how far each permission reaches from the assigned units (Keycloak `custodian_id`/`allowed_custodian_ids`, set through `PUT /admin/users/{id}/custodian`): `OWN`, `BELOW` (own and below) or `ALL`. Writes check permission and unit together with `ActorContext.Can(permission, custodianId)` or `Require(...)`, reads `CanViewCustodian`; never check the two separately, or the wide reach of one role would extend another. Headquarters (#1) views every custodian, everyone else their own plus wherever a stock permission reaches; `admin` acts everywhere; a business role without a unit is not onboarded. See `docs/ROLE_MATRIX.md`.
- **CQRS-lite request flow**:
  1. HTTP request hits a minimal-API route on an `IEndpoint` implementation (`Endpoint/EndpointExtensions` reflection-scans and maps them).
  2. **Reads** call `ICatalogRepository` directly (EF Core, `AsNoTracking`).
  3. **Writes** post a command record to Wolverine `IMessageBus.InvokeAsync<T>()`. Wolverine discovers static `Handle(command, repo, ct)` methods via runtime codegen; FluentValidation runs first.
  4. Repositories persist via the scoped `DbContext` (itself the unit of work). Validation errors, conflicts, and PostgreSQL errors are mapped to `ApiResponse` by the module's endpoint filter.
- **Persistence**: EF Core 10 PostgreSQL (`Npgsql.EntityFrameworkCore.PostgreSQL`) for Catalog writes (`CatalogDbContext`), provisioned via Aspire (`Aspire.Hosting.PostgreSQL`). In-process Wolverine queues — no broker; queued integration events don't survive restart.
- **Errors**: `CatalogConflictException` → 409; PostgreSQL `SqlState` `23505` → 409 (unique), `23P01` and `40P01` → 409 (Custody: serials already received, deadlock), `23503` → 400 (FK); `ApiResponse` envelope; ProblemDetails as backstop.

⚠️ `QLAC.Server/Program.cs` does **not** yet register `CatalogDbContext`, `ICatalogRepository`, or `MapEndpoints` — Catalog wiring into the host is incomplete; tests construct the repository/context directly.

## Key Directories
| Path | Purpose |
|---|---|
|`QLAC.BuildingBlocks.Core/`|Class library (ASP.NET Core + EF Core only): `IEndpoint` scanning + `ApiResponse` envelope (`Endpoint/`); paging (`IPagedList<T>`, `PagedQuery`, `ToPagedListAsync` in `Pagination/`); `IRestClient` (`Http/`)|
|`QLAC.BuildingBlocks/`|Class library referencing Core: actor/auth middleware (`Auth/`); S3 object storage (`Storage/`)|
| `QLAC.Server/Modules/Catalog/` | Endpoints, commands (+validators), repository, `CatalogDbContext` & migrations |
| `QLAC.AppHost/` | Aspire orchestration: `AppHost.cs` (local run), `DeploymentStack.cs` + `deploy/` (AWS demo) |
| `infra/` | OpenTofu stack, server scripts, and setup/teardown scripts for the AWS demo (read `infra/README.md` first) |
| `QLAC.Server.Tests/` | xUnit integration tests |
| `frontend/src/` | React SPA (Vite dev proxy `/api` → server) |

## Development Commands
```bash
# Full stack (requires .NET 10 SDK, Aspire CLI, Node ^20.19||>=22.13, pnpm 12.18 via corepack)
aspire run                          # or: dotnet run --project QLAC.AppHost
dotnet dev-certs https --trust      # once

# Backend
dotnet build QLAC.Server
dotnet test QLAC.Server.Tests/QLAC.Server.Tests.csproj --configuration Release -- RunConfiguration.TreatNoTestsAsError=true   # needs Docker

# Frontend (from frontend/)
pnpm dev        # vite
pnpm build      # tsc -b && vite build
pnpm lint       # eslint

# Write the AWS demo's Compose file (deploys run from .github/workflows/deploy.yml)
aspire publish

# Infrastructure (no AWS access needed)
tofu fmt -check -recursive infra && tofu -chdir=infra init -backend=false && tofu -chdir=infra validate
```

## Code Conventions & Common Patterns
- `.editorconfig`: LF, 4-space indent, Allman braces, usings outside namespace, System-first sorting. `Directory.Build.props` under `QLAC.Server/` sets `net10.0`, `ImplicitUsings`, `Nullable` — applies to the Server tree only.
- **Commands**: request `record` + `AbstractValidator<T>` + static `Handle(cmd, IRepository, ct)` method in one file (e.g. `Modules/Catalog/CreateCertificateTemplate.cs`). Queries are unmarked and go through `IMessageBus.InvokeAsync<TResult>`.
- **Stock changes** (`SerialHolding`, `QuantityBalance`, `AgentQuantityBalance`) go only through `CustodyStock` (`Modules/Custody/Stock/`): `ReceiveAsync`, `ReserveAsync`, `ReleaseAsync`, `MoveAsync` (between a unit and its agents), `IsHeldByAgentAsync`, `CountAvailableAsync`, `EnsureFreeAsync`, `WriteOffAsync` (lost or damaged). It stages changes; the handler saves them together with the voucher.
- **Voucher codes** (receipt, allocation, request, recall, agent transfer) are made by `VoucherCodes.NextAsync` inside the transaction that saves the voucher. Requests never carry a code.
- **New modules** must register a scoped `DbContext` and repository; concrete-context handlers need `options.CodeGeneration.AlwaysUseServiceLocationFor<TDbContext>()`. Cross-assembly handlers need `options.Discovery.IncludeAssembly(...)`.
- **Database naming**: all columns snake_case (`JsonNamingPolicy.SnakeCaseLower`); IDs are plain `long`.
- **Seed ids**: keep the ids in `scripts/seed-catalog-refs.sql` in sync with `frontend/src/reference-data.ts`, which resolves them statically.
- **Frontend text** goes through `useTranslate`/`translate` with the Vietnamese text as the key and an English entry in `frontend/src/i18n/en.ts` (see `frontend/README.md`, Languages).
- Tests use snake_case method names stating behavior (`Reusing_last_committed_serial_is_rejected`).
- Typos exist (`CatalogEnpoints.cs`); don't propagate them to new files.
- **Playwright page objects** (`frontend/e2e/`): selectors live in the page objects under `pages/`. `specs/*.spec.ts` never call `getByRole`, `getByText` or any other `getBy*`, nor `locator()`, on `page` or on a locator. A page object exposes each element as a `Locator` property, and a spec only reads that property and calls its methods (`await templates.saveButton.click()`, `await expect(templates.errorAlert).toBeVisible()`). An element that depends on a runtime value (a row by code) is a page-object method that returns a `Locator`.
- **Playwright API calls** (`frontend/e2e/`): HTTP requests to the app live in `QlacApi` (`support/api.ts`, the `api` fixture). `specs/*.spec.ts` call its business methods (`await api.receiveStock({...})`) and never use `page.request`, a URL or a CSRF token. A method that sets up data asserts the success status itself; a method named `...Status` returns the status for the spec to assert.

## Important Files
- `QLAC.Server/Program.cs` — entry point (Wolverine, ProblemDetails, `/api` group, `UseFileServer`)
- `QLAC.Server/Extensions.cs` — OTel/service defaults, `/health` `/alive` endpoints
- `QLAC.Server/README.md` — authoritative messaging/persistence conventions (read before adding modules)
- `docs/ZUSTAND.md` — authoritative frontend state & Zustand conventions (read before adding or editing Zustand stores, persisting UI preferences, or managing cross-route client state)
- `QLAC.AppHost/AppHost.cs` — resource graph, health check, frontend wiring
- `QLAC.Server/Modules/Catalog/Data/CatalogDbContext.cs` — schema model
- `QLAC.Server/Modules/Catalog/Repository/CatalogRepository.cs` — conflict rules (serial overlap, retired templates, schema exclusivity)
- `QLAC.slnx`, `aspire.config.json`, `.github/workflows/integration.yml`, `.github/workflows/e2e.yml`

## Runtime/Tooling Preferences
- .NET SDK 10; Aspire CLI; `QLAC.slnx` (XML solution format — build per-project or via aspire).
- Frontend: **pnpm** (corepack), not npm/yarn; `frontend.esproj` has build/install disabled (IDE integration only).
- Docker/Podman needed only for tests (Testcontainers) and `aspire publish`.
- Preserve frontend `package.json` security `overrides` pins on dependency bumps.
- `QLAC.AppHost.csproj` pins `YamlDotNet` to override the vulnerable transitive 18.1.0 (GHSA-r5w3-c3gf-w53h). Drop the pin once Aspire depends on 18.1.2 or later.
- `.agents/` is gitignored by convention.

## Testing & QA
- xUnit 2.9.3, integration-style: real `CatalogDbContext` on PostgreSQL (`Testcontainers.PostgreSql`) with `Database.MigrateAsync()`, exercising repositories directly. No mocking libraries.
- Test data: set up first, call the API, then use the ids and versions it returns. Only input data may be literal (random where a database or realm is shared). Units come from `TestUnits`, an unknown id is `TestIds.Missing`, and e2e reference rows come from `frontend/e2e/support/reference.ts`. See "Test data rules" in `docs/TESTS.md`.
- Pattern: fresh `DbContext` per phase (seed → act → assert with a separate reader context); assert on exception **and** post-state.
- CI (`.github/workflows/integration.yml`) runs on pushes to every branch except `main`, comparing the branch with `main`: the backend test project when backend files change (Keycloak tests and all other tests in two parallel jobs), the AppHost build when `QLAC.AppHost/` changes, and frontend lint, build and Vitest logic tests when `frontend/` changes. Changes under `infra/` or the workflows also get OpenTofu and shellcheck checks. Playwright e2e (`.github/workflows/e2e.yml`) runs on PRs to `main` only, in two parallel jobs, when the backend, `frontend/` or `QLAC.AppHost/keycloak/` changes, each on its own stack from `frontend/e2e/stack/compose.yml`; it is not a required check. The required `Integration tests` check passes only when both backend jobs and the AppHost build do; a PR uses the result of the push of its latest commit. Merges to `main` deploy the AWS demo while the `AWS_DEPLOY_ENABLED` repository variable is `true`. `docs/TESTS.md` lists the high-level test cases and the tests that automate them; update it when tests change.
- Filter: `dotnet test --filter "FullyQualifiedName~PrintBatchTests"`.

## External Docs
https://wolverinefx.net/llms-full.txt