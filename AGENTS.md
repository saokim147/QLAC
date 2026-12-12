# Repository Guidelines

## Project Overview
QLAC is an insurance certificate/print management system: a .NET 10 modular-monolith minimal API (`QLAC.Server`) orchestrated by .NET Aspire (`QLAC.AppHost`), with a React 19 + Vite + TypeScript frontend (`frontend/`) served from the server's `wwwroot` at publish time. Domain: certificate templates (ownership scope, tracking modes, serial schemas), print batches with serial ranges, printers, packaging units.

## Architecture & Data Flow
- **Aspire AppHost** boots two resources: the server project and a Vite app (pnpm). Dev dashboard at `qlac.dev.localhost` (HTTPS 17017). Publish flattens to one container (`PublishWithContainerFiles`).
- **Modular monolith**: feature modules live in `QLAC.Server/Modules/<Module>/`; shared DDD/messaging infrastructure in `QLAC.Server/BuildingBlocks/`. Currently one module: `Modules/Catalog/`.
- **CQRS-lite request flow**:
  1. HTTP request hits a minimal-API route on an `IEndpoint` implementation (`Endpoint/EndpointExtensions` reflection-scans and maps them).
  2. **Reads** call `ICatalogRepository` directly (EF Core, `AsNoTracking`).
  3. **Writes** post a command record to Wolverine `IMessageBus.InvokeAsync<T>()`. Wolverine discovers static `Handle(command, repo, ct)` methods via runtime codegen; FluentValidation runs first.
  4. Commands marked `ICommand` get `UnitOfWorkMiddleware`: commit = dispatch domain events off aggregates → `SaveChanges`. Integration events are serialized into the outbox (`OutboxMessage`) — staging a record does not send it.
  5. Aggregates implement `IAggregateRoot` and raise `DomainEventBase` events; `DomainEventsDispatcher` runs registered handlers and writes `IDomainEventNotification`s to the `IOutbox`.
- **Persistence**: EF Core 10 SQLite for Catalog writes (`CatalogDbContext`); Dapper + SqlClient scaffolding exists in BuildingBlocks for read paths. In-process Wolverine queues — no broker; queued integration events don't survive restart.
- **Errors**: `CatalogConflictException` → 409; SQLite ext codes 2067 → 409 (unique), 787 → 400 (FK); `ApiResponse` envelope; ProblemDetails as backstop.

⚠️ `QLAC.Server/Program.cs` does **not** yet register `CatalogDbContext`, `ICatalogRepository`, or `MapEndpoints` — Catalog wiring into the host is incomplete; tests construct the repository/context directly.

## Key Directories
| Path | Purpose |
|---|---|
| `QLAC.Server/BuildingBlocks/` | DDD kernel (`Domain/`), `ICommand`/outbox (`Application/`), UoW/dispatching (`Infrastructure/`), endpoint helpers (`Endpoint/`) |
| `QLAC.Server/Modules/Catalog/` | Endpoints, commands (+validators), repository, `CatalogDbContext` & migrations |
| `QLAC.AppHost/` | Aspire orchestration (`AppHost.cs`) |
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

# Publish (container runtime required)
aspire publish
```

## Code Conventions & Common Patterns
- `.editorconfig`: LF, 4-space indent, Allman braces, usings outside namespace, System-first sorting. `Directory.Build.props` under `QLAC.Server/` sets `net10.0`, `ImplicitUsings`, `Nullable` — applies to the Server tree only.
- **Commands**: request `record` + `AbstractValidator<T>` + static `Handle(cmd, IRepository, ct)` method in one file (e.g. `Modules/Catalog/CreateCertificateTemplate.cs`). Queries are unmarked and go through `IMessageBus.InvokeAsync<TResult>`.
- **New modules** must register: scoped `DbContext`, `IUnitOfWork`, `IDomainEventsAccessor`, `IDomainEventsDispatcher`, `IOutbox`, notification mapper; concrete-context handlers need `options.CodeGeneration.AlwaysUseServiceLocationFor<TDbContext>()`. Cross-assembly handlers need `options.Discovery.IncludeAssembly(...)`.
- **Pre-commit reactions**: `services.AddDomainEventHandler<TEvent>((sp,e,ct)=>...)` (same save) instead of integration events when failure must abort the commit.
- **Database naming**: all columns snake_case (`JsonNamingPolicy.SnakeCaseLower`); strongly-typed IDs via `TypedIdValueBase` + `StronglyTypedIdValueConverterSelector`.
- Tests use snake_case method names stating behavior (`Reusing_last_committed_serial_is_rejected`).
- Typos exist (`CatalogEnpoints.cs`); don't propagate them to new files.

## Important Files
- `QLAC.Server/Program.cs` — entry point (Wolverine, ProblemDetails, `/api` group, `UseFileServer`)
- `QLAC.Server/Extensions.cs` — OTel/service defaults, `/health` `/alive` endpoints
- `QLAC.Server/README.md` — authoritative messaging/persistence conventions (read before adding modules)
- `QLAC.AppHost/AppHost.cs` — resource graph, health check, frontend wiring
- `QLAC.Server/Modules/Catalog/Data/CatalogDbContext.cs` — schema model
- `QLAC.Server/Modules/Catalog/Repository/CatalogRepository.cs` — conflict rules (serial overlap, retired templates, schema exclusivity)
- `QLAC.slnx`, `aspire.config.json`, `.github/workflows/integration.yml`

## Runtime/Tooling Preferences
- .NET SDK 10; Aspire CLI; `QLAC.slnx` (XML solution format — build per-project or via aspire).
- Frontend: **pnpm** (corepack), not npm/yarn; `frontend.esproj` has build/install disabled (IDE integration only).
- Docker/Podman needed only for tests (Testcontainers) and `aspire publish`.
- Preserve frontend `package.json` security `overrides` pins on dependency bumps.
- `.agents/` is gitignored by convention.

## Testing & QA
- xUnit 2.9.3, integration-style: real `CatalogDbContext` on SQLite (`/tmp/catalog.db`) with `Database.MigrateAsync()`, exercising repositories directly. No mocking libraries.
- Pattern: fresh `DbContext` per phase (seed → act → assert with a separate reader context); assert on exception **and** post-state.
- `PrintBatchTests` uses a self-reentrant Testcontainers pattern: gated by `QLAC_CONTAINER_SCENARIO`, it re-runs itself inside a `dotnet/sdk:10.0.300` container via `dotnet vstest --Tests:<FullName>` to force cross-process races on SQLite. Reuse this pattern for concurrency scenarios.
- CI (`.github/workflows/integration.yml`) runs the test project on PRs to main only; no frontend lint/typecheck job.
- Filter: `dotnet test --filter "FullyQualifiedName~PrintBatchTests"`.
