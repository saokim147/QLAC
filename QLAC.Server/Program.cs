using Asp.Versioning;
using Microsoft.EntityFrameworkCore;
using QLAC.Server;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.BuildingBlocks.Storage;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Identity;
using QLAC.Server.Modules.Identity.Data;
using QLAC.Server.Modules.Identity.KeycloakAdmin;
using Wolverine;
using Wolverine.FluentValidation;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.Host.UseWolverine(options =>
{
    options.ApplicationAssembly = typeof(Program).Assembly;
    options.UseFluentValidation();
    options.Policies.AddMiddleware<ActorPropagationWolverineMiddleware>();
    options.CodeGeneration.AlwaysUseServiceLocationFor<CatalogDbContext>();
    options.CodeGeneration.AlwaysUseServiceLocationFor<CustodyDbContext>();
    options.CodeGeneration.AlwaysUseServiceLocationFor<IdentityDbContext>();
    options.CodeGeneration.AlwaysUseServiceLocationFor<KeycloakAdminClient>();
});

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<BadRequestExceptionHandler>();
builder.Services.AddApiVersioning(options =>
{
    options.DefaultApiVersion = new ApiVersion(1);
    options.ReportApiVersions = true;
    options.AssumeDefaultVersionWhenUnspecified = false;
    options.ApiVersionReader = new UrlSegmentApiVersionReader();
});

builder.Services.AddDbContext<CatalogDbContext>((sp, options) =>
    options.UseNpgsql(sp.GetRequiredService<IConfiguration>().GetConnectionString("Catalog")));
builder.Services.AddDbContext<CustodyDbContext>((sp, options) =>
    options.UseNpgsql(sp.GetRequiredService<IConfiguration>().GetConnectionString("Catalog")));
builder.Services.AddQlacAuthentication(builder.Configuration);
builder.Services.AddObjectStorage(builder.Configuration);
builder.Services.AddEndpoints(typeof(Program).Assembly);

var app = builder.Build();

app.UseExceptionHandler();

using (var scope = app.Services.CreateScope())
{
    scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>().Current = ActorContext.System;
    await scope.ServiceProvider.GetRequiredService<CatalogDbContext>().Database.MigrateAsync();
    await scope.ServiceProvider.GetRequiredService<CustodyDbContext>().Database.MigrateAsync();
    await scope.ServiceProvider.GetRequiredService<IdentityDbContext>().Database.MigrateAsync();
    await app.Services.GetRequiredService<DatabaseRoleMatrixSource>().LoadAsync(
        await CustodianHierarchy.LoadAsync(scope.ServiceProvider.GetRequiredService<CustodyDbContext>(), CancellationToken.None));

    if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Seed:Enabled"))
    {
        await CatalogSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<CatalogDbContext>());
    }

    if (app.Environment.IsDevelopment())
    {
        await scope.ServiceProvider.GetRequiredService<KeycloakDevelopmentReconciler>()
            .EnsureRealmThemeAsync();
    }

    await scope.ServiceProvider.GetRequiredService<DefaultAdminBootstrapper>().EnsureDefaultAdminAsync();
}

app.UseAuthentication();
app.UseAuthorization();
app.UseQlacActorHydration();

var apiVersionSet = app.NewApiVersionSet()
    .HasApiVersion(new ApiVersion(1))
    .ReportApiVersions()
    .Build();

var api = app.MapGroup("/api/v{version:apiVersion}")
    .WithApiVersionSet(apiVersionSet)
    .MapToApiVersion(1)
    .AddEndpointFilter<CsrfValidationFilter>();

app.MapEndpoints(api);

app.MapDefaultEndpoints();

app.UseFileServer();

app.Run();

public partial class Program;
