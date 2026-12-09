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

- Mark write commands with `QLAC.Server.BuildingBlocks.Application.ICommand`. Their Wolverine middleware commits the scoped `IUnitOfWork` after a successful handler. Leave queries unmarked.
- Register the module's scoped `DbContext`, `IUnitOfWork`, `IDomainEventsAccessor`, `IDomainEventsDispatcher`, `IOutbox` and notification mapper. The unit of work dispatches aggregate events **before** saving changes. If a handler takes a concrete module context, use `options.CodeGeneration.AlwaysUseServiceLocationFor<MyDbContext>()` so it resolves the same scoped instance as the unit of work.
- Register pre-commit reactions with `services.AddDomainEventHandler<TEvent>((sp, e, ct) => ...)`. They run sequentially in the raising scope so their changes participate in the same save. Use these callbacks, not queued integration events, when a failure must abort the commit.
- For events that also need an outbox record, register `services.AddDomainEventNotification<TEvent>(e => new MyNotification(e, e.Id))` and map the notification type to its persisted name. Staging an outbox record does not itself send the integration event.

## Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /health`, `GET /alive` | Health probes (development only) |

`Modules/` and `API/` are empty placeholders for feature modules.


