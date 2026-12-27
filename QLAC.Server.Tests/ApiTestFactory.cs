using System.Globalization;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Storage;
using QLAC.Server.Modules.Custody.Data;
using Xunit;

namespace QLAC.Server.Tests;

public sealed class ApiTestHost : IAsyncLifetime
{
    private readonly SwitchableConfigurationProvider _configProvider = new();
    private IObjectStorage? _currentStorage;
    private WebApplicationFactory<Program>? _factory;

    internal RoleMatrix? RoleMatrix { get; set; }

    internal SaveRaceInterceptor CustodySaveRace { get; } = new();

    public IServiceProvider Services => EnsureFactory().Services;

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        if (_factory is not null)
        {
            await _factory.DisposeAsync();
        }
    }

    internal HttpClient UseDatabase(PostgresTestDatabase database, IObjectStorage? storage = null)
        => CreateActorClient(database, TestActors.SystemOperator, storage);

    internal HttpClient CreateAnonymousClient(PostgresTestDatabase database, IObjectStorage? storage = null)
    {
        _configProvider.SetConnectionString(database.ConnectionString);
        _currentStorage = storage;
        return EnsureFactory().CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
        });
    }

    internal HttpClient CreateActorClient(
        PostgresTestDatabase database,
        ActorContext actor,
        IObjectStorage? storage = null)
    {
        var client = CreateAnonymousClient(database, storage);
        var encoded = Convert.ToBase64String(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new TestActorPayload(
            actor.UserId,
            actor.Username,
            actor.DisplayName,
            actor.Email,
            [.. actor.Roles],
            actor.PrimaryCustodianId,
            [.. actor.AllowedCustodianIds],
            actor.IsSystemActor))));
        client.DefaultRequestHeaders.Add(TestAuthHandler.HeaderName, encoded);
        return client;
    }

    private WebApplicationFactory<Program> EnsureFactory()
    {
        if (_factory is not null)
        {
            return _factory;
        }

        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.UseContentRoot(AppContext.BaseDirectory);
            builder.ConfigureLogging(logging => logging.SetMinimumLevel(LogLevel.Warning));
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.Add(new SwitchableConfigurationSource(_configProvider));
            });
            builder.ConfigureTestServices(services =>
            {
                services.AddAuthentication(options =>
                    {
                        options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                        options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                        options.DefaultForbidScheme = TestAuthHandler.SchemeName;
                    })
                    .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });

                services.ConfigureDbContext<CustodyDbContext>(options => options.AddInterceptors(CustodySaveRace));

                services.RemoveAll<IRoleMatrixSource>();
                services.AddSingleton<IRoleMatrixSource>(new SwitchableRoleMatrixSource(() => RoleMatrix ?? TestRoleMatrix.BuiltIn));

                services.RemoveAll<IObjectStorage>();
                services.AddSingleton<IObjectStorage>(sp =>
                {
                    var fallback = new S3ObjectStorage(sp.GetRequiredService<IOptions<StorageOptions>>());
                    return new SwitchableObjectStorage(() => _currentStorage, fallback);
                });
            });
        });

        return _factory;
    }

    private sealed class SwitchableRoleMatrixSource(Func<RoleMatrix> current) : IRoleMatrixSource
    {
        public RoleMatrix Current => current();
    }

    private sealed record TestActorPayload(
        string? UserId,
        string? Username,
        string? DisplayName,
        string? Email,
        string[] Roles,
        long? PrimaryCustodianId,
        long[] AllowedCustodianIds,
        bool IsSystemActor);

    private sealed class TestAuthHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger,
        UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        public const string SchemeName = "TestAuth";
        public const string HeaderName = "X-Test-Actor";

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue(HeaderName, out var values) ||
                string.IsNullOrWhiteSpace(values.FirstOrDefault()))
            {
                return Task.FromResult(AuthenticateResult.NoResult());
            }

            var json = Encoding.UTF8.GetString(Convert.FromBase64String(values.First()!));
            var payload = JsonSerializer.Deserialize<TestActorPayload>(json);
            if (payload is null)
            {
                return Task.FromResult(AuthenticateResult.Fail("Invalid test actor header."));
            }

            var claims = new List<Claim>();
            if (!string.IsNullOrWhiteSpace(payload.UserId))
                claims.Add(new Claim(QlacClaimTypes.Subject, payload.UserId));
            if (!string.IsNullOrWhiteSpace(payload.Username))
                claims.Add(new Claim(QlacClaimTypes.Username, payload.Username));
            if (!string.IsNullOrWhiteSpace(payload.DisplayName))
                claims.Add(new Claim(QlacClaimTypes.DisplayName, payload.DisplayName));
            if (!string.IsNullOrWhiteSpace(payload.Email))
                claims.Add(new Claim(QlacClaimTypes.Email, payload.Email));
            if (payload.PrimaryCustodianId is { } primary)
                claims.Add(new Claim(QlacClaimTypes.CustodianId, primary.ToString(CultureInfo.InvariantCulture)));
            foreach (var custodianId in payload.AllowedCustodianIds)
                claims.Add(new Claim(QlacClaimTypes.AllowedCustodianIds, custodianId.ToString(CultureInfo.InvariantCulture)));
            foreach (var role in payload.Roles)
                claims.Add(new Claim(QlacClaimTypes.Role, role));

            var identity = new ClaimsIdentity(claims, SchemeName, QlacClaimTypes.Username, QlacClaimTypes.Role);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
        }
    }

    private sealed class SwitchableConfigurationSource(SwitchableConfigurationProvider provider) : IConfigurationSource
    {
        public IConfigurationProvider Build(IConfigurationBuilder builder) => provider;
    }

    private sealed class SwitchableConfigurationProvider : ConfigurationProvider
    {
        public SwitchableConfigurationProvider()
        {
            Set("Auth:Authority", "https://keycloak.test.local");
            Set("Auth:Realm", "qlac");
            Set("Auth:ClientId", "qlac-bff");
            Set("Auth:ClientSecret", "test-secret");
            Set("Auth:RequireHttpsMetadata", "false");
        }

        public void SetConnectionString(string connectionString) =>
            Set("ConnectionStrings:Catalog", connectionString);
    }
}

internal static class TestActors
{
    public static ActorContext SystemOperator { get; } = new(
        IsAuthenticated: true,
        UserId: "test-system",
        Username: "test.system",
        DisplayName: "Test System",
        Email: "test.system@qlac.local",
        Roles: new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            TestRoles.CatalogEditor,
            TestRoles.CustodyOperator
        },
        PrimaryCustodianId: TestUnits.Headquarters,
        AllowedCustodianIds: new HashSet<long>(TestUnits.All),
        RoleMatrix: TestRoleMatrix.BuiltIn,
        IsSystemActor: false);

    public static ActorContext UnonboardedUser { get; } = new(
        IsAuthenticated: true,
        UserId: "new-user-1",
        Username: "new.user",
        DisplayName: "New User",
        Email: "new.user@qlac.local",
        Roles: new HashSet<string>(StringComparer.OrdinalIgnoreCase),
        PrimaryCustodianId: null,
        AllowedCustodianIds: new HashSet<long>(),
        RoleMatrix: TestRoleMatrix.BuiltIn);

    public static ActorContext Admin { get; } = new(
        IsAuthenticated: true,
        UserId: "uid-admin",
        Username: "admin",
        DisplayName: "Admin",
        Email: "admin@qlac.local",
        Roles: new HashSet<string>(StringComparer.OrdinalIgnoreCase) { QlacRoles.Admin },
        PrimaryCustodianId: null,
        AllowedCustodianIds: new HashSet<long>(),
        RoleMatrix: TestRoleMatrix.BuiltIn);

    public static ActorContext HqOfficer { get; } = Create(
        "kt.tsc", [TestRoles.CatalogEditor, TestRoles.CustodyOperator], TestUnits.Headquarters);

    public static ActorContext CompanyAOperator { get; } = Create(
        "qldl.angiang", [TestRoles.CatalogEditor, TestRoles.CustodyOperator], TestUnits.CompanyA);

    public static ActorContext CompanyBOperator { get; } = Create(
        "qldl.binhduong", [TestRoles.CatalogEditor, TestRoles.CustodyOperator], TestUnits.CompanyB);

    public static ActorContext DepartmentAOperator { get; } = Create(
        "pkt01.angiang", [TestRoles.CustodyOperator], TestUnits.DepartmentA);

    private static ActorContext Create(string username, string[] roles, long custodianId) => new(
        IsAuthenticated: true,
        UserId: $"uid-{username}",
        Username: username,
        DisplayName: username,
        Email: $"{username}@qlac.local",
        Roles: new HashSet<string>(roles, StringComparer.OrdinalIgnoreCase),
        PrimaryCustodianId: custodianId,
        AllowedCustodianIds: new HashSet<long> { custodianId },
        RoleMatrix: TestRoleMatrix.BuiltIn);
}
