using QLAC.Server;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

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

