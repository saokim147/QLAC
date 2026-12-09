# Server

ASP.NET Core minimal API modular monolith architecture   
- OpenTelemetry metrics, traces, and logs, exported via OTLP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set (the Aspire dashboard sets this automatically during `aspire run`).
- Health checks: `/health` (readiness) and `/alive` (liveness), dev environments only.
- Service discovery + standard HTTP resilience for outgoing calls.
- `app.UseFileServer()` serves `wwwroot` static files — at publish time, the built frontend is copied here (`PublishWithContainerFiles` in the AppHost).

## Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /health`, `GET /alive` | Health probes (development only) |

`Modules/` and `API/` are empty placeholders for feature modules.


