# QLAC

An [Aspire](https://aspire.dev)-orchestrated starter app: an ASP.NET Core minimal API with a React + Vite + Tailwind CSS frontend.

| Directory | Description |
| --- | --- |
| [QLAC.AppHost/](QLAC.AppHost/) | Aspire orchestrator — runs and wires the services, publishes the app |
| [QLAC.Server/](QLAC.Server/README.md) | ASP.NET Core minimal API (.NET 10) |
| [frontend/](frontend/README.md) | React 19 + TypeScript + Vite + Tailwind CSS (pnpm) |

## Prerequisites

- [.NET SDK 10.0](https://dotnet.microsoft.com/download/dotnet/10.0)
- [Aspire CLI](https://aspire.dev/get-started/install-cli/) 
- Node.js `^20.19.0 || >=22.13.0` and pnpm `12.18.0` (`corepack enable`)
- A container runtime (Docker or Podman) — only needed for publish/deploy
- Trusted dev certificates: `dotnet dev-certs https --trust`

## Run

```bash
aspire run
# or
dotnet run --project QLAC.AppHost
```

The Aspire dashboard opens automatically with both resources, their logs, and telemetry. The AppHost listens on `qlac.dev.localhost` (HTTPS `17017`, HTTP `15169`).

## Publish

```bash
aspire publish
```

Writes a Docker Compose file for the AWS demo: Traefik, the API server (which serves the built frontend from `wwwroot`), Keycloak, PostgreSQL and Redis (`QLAC.AppHost/DeploymentStack.cs`).

## Deploy

The demo runs on one AWS server, created with OpenTofu and deployed by GitHub Actions. [infra/README.md](infra/README.md) covers setup, cost limits, backups and deleting everything.
