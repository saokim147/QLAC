using Microsoft.EntityFrameworkCore;
using QLAC.Server;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Repository;
using Wolverine;
using Wolverine.FluentValidation;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.Host.UseWolverine(options =>
{
    options.UseFluentValidation();
    options.CodeGeneration.AlwaysUseServiceLocationFor<CatalogDbContext>();
    options.CodeGeneration.AlwaysUseServiceLocationFor<CustodyDbContext>();
});

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<BadRequestExceptionHandler>();

builder.Services.AddDbContext<CatalogDbContext>((sp, options) =>
    options.UseNpgsql(sp.GetRequiredService<IConfiguration>().GetConnectionString("Catalog")));
builder.Services.AddDbContext<CustodyDbContext>((sp, options) =>
    options.UseNpgsql(sp.GetRequiredService<IConfiguration>().GetConnectionString("Catalog")));
builder.Services.AddScoped<ICatalogRepository, CatalogRepository>();
builder.Services.AddScoped<ICustodyRepository, CustodyRepository>();
builder.Services.AddEndpoints(typeof(Program).Assembly);

var app = builder.Build();

app.UseExceptionHandler();

using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<CatalogDbContext>().Database.MigrateAsync();
    await scope.ServiceProvider.GetRequiredService<CustodyDbContext>().Database.MigrateAsync();

    if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Seed:Enabled"))
    {
        await CatalogSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<CatalogDbContext>());
    }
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

public partial class Program;
