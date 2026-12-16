# Server

ASP.NET Core minimal API modular monolith architecture   
- OpenTelemetry metrics, traces, and logs, exported via OTLP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set (the Aspire dashboard sets this automatically during `aspire run`).
- Health checks: `/health` (readiness) and `/alive` (liveness), dev environments only.
- Service discovery + standard HTTP resilience for outgoing calls.
- `app.UseFileServer()` serves `wwwroot` static files — at publish time, the built frontend is copied here (`PublishWithContainerFiles` in the AppHost).

## Messaging

Inject Wolverine's `IMessageBus` into endpoints or services:

| Call | Use |
| --- | --- |
| `await bus.InvokeAsync(command, cancellationToken)` | Run a command and wait for completion. |
| `await bus.InvokeAsync<TResult>(query, cancellationToken)` | Run a query and return its result. |
| `await bus.PublishAsync(integrationEvent)` | Enqueue an event for subscribers without waiting for them to finish. |

Wolverine discovers public `*Handler` classes with `Handle` or `HandleAsync` methods in the server assembly. When a module moves into a separate assembly, include it with `options.Discovery.IncludeAssembly(...)`. The server uses in-process queues: no external broker is required, and queued integration events do not survive a restart.

For modules that persist changes:

- Command and query handlers are static `Handle(message, dbContext, ...)` methods under `Modules/<Module>/Commands/` and `Modules/<Module>/Queries/`, operating directly on the module's scoped `DbContext` (the unit of work). Register `options.CodeGeneration.AlwaysUseServiceLocationFor<MyDbContext>()` for each module context. Cross-module reads go through `IMessageBus`.
- FluentValidation failures surface as `ValidationException`; endpoint filters map them (and module conflict exceptions) to the `ApiResponse` envelope.
- If an outbox is needed later, use Wolverine's EF Core outbox rather than hand-rolled infrastructure.

## Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /health`, `GET /alive` | Health probes (development only) |

`Modules/` and `API/` are empty placeholders for feature modules.


