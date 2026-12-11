using QLAC.Server;
using QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;
using Wolverine;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.Host.UseWolverine(options =>
    options.UseDomainEventDispatching());

builder.Services.AddProblemDetails();

var app = builder.Build();

app.UseExceptionHandler();





var api = app.MapGroup("/api");

api.MapGet("weatherforecast", () =>
{
    return "Hello World";
})
.WithName("GetWeatherForecast");

app.MapDefaultEndpoints();

app.UseFileServer();

app.Run();

