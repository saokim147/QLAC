using Microsoft.EntityFrameworkCore;
using QLAC.Server;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using Wolverine;
using Wolverine.FluentValidation;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.Host.UseWolverine(options =>
{
    options.UseFluentValidation();
    options.CodeGeneration.AlwaysUseServiceLocationFor<CatalogDbContext>();
});

builder.Services.AddProblemDetails();

builder.Services.AddDbContext<CatalogDbContext>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("Catalog") ?? "Data Source=catalog.db"));
builder.Services.AddScoped<ICatalogRepository, CatalogRepository>();
builder.Services.AddEndpoints(typeof(Program).Assembly);

var app = builder.Build();

app.UseExceptionHandler();

using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<CatalogDbContext>().Database.MigrateAsync();
}

var api = app.MapGroup("/api");

app.MapEndpoints(api);

api.MapGet("weatherforecast", () =>
{
    return "Hello World";
})
.WithName("GetWeatherForecast");

app.MapDefaultEndpoints();

app.UseFileServer();

app.Run();
