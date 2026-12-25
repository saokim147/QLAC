using System.Net;
using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Http;
using QLAC.Server.Modules.Identity;
using Xunit;

namespace QLAC.Server.Tests.Auth;

public sealed class ReconcilerKeycloakIntegrationTests(KeycloakFixture keycloak)
    : IClassFixture<KeycloakFixture>, IAsyncLifetime
{
    private const string AdminPassword = "admin";
    private const string AdminApiClientId = "qlac-admin-api";
    private const string AdminApiClientSecret = "qlac-admin-api-dev-secret";
    private const string BffClientId = "qlac-bff";

    private readonly HttpClient _http = new();
    private RestClient _rest = null!;

    private string RealmUrl => $"{keycloak.BaseUrl}/admin/realms/qlac";

    public async Task InitializeAsync()
    {
        _rest = new RestClient(_http);
        var token = await _rest.PostFormAsync<JsonObject>(
            $"{keycloak.BaseUrl}/realms/master/protocol/openid-connect/token",
            new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = "admin-cli",
                ["username"] = "admin",
                ["password"] = AdminPassword,
            });
        _http.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token!["access_token"]!.GetValue<string>());
    }

    public Task DisposeAsync()
    {
        _http.Dispose();
        return Task.CompletedTask;
    }

    [Fact]
    public async Task Drifted_realm_is_repaired_and_a_second_run_changes_nothing()
    {
        await DriftRealmAsync();

        Assert.Empty(await ReconcileAsync(AdminPassword));
        var repaired = await AssertRealmIsReconciledAsync();

        Assert.Empty(await ReconcileAsync(AdminPassword));
        Assert.Equal(repaired, await AssertRealmIsReconciledAsync());
    }

    [Fact]
    public async Task Rejected_admin_credentials_skip_reconciliation_with_a_warning()
    {
        await SetLoginThemeAsync("keycloak");

        var warning = Assert.Single(await ReconcileAsync("wrong-password"));

        Assert.Contains("master token request returned HTTP 401", warning);
        var realm = await _rest.GetAsync<JsonObject>(RealmUrl);
        Assert.Equal("keycloak", realm!["loginTheme"]!.GetValue<string>());
    }

    private async Task DriftRealmAsync()
    {
        await SetLoginThemeAsync("keycloak");

        var bff = await FindClientAsync(BffClientId);
        bff!["directAccessGrantsEnabled"] = true;
        bff["serviceAccountsEnabled"] = true;
        await _rest.PutAsync<JsonObject, object>($"{RealmUrl}/clients/{Id(bff)}", bff);

        if (await FindClientAsync(AdminApiClientId) is { } adminApi)
        {
            await _rest.DeleteAsync($"{RealmUrl}/clients/{Id(adminApi)}");
        }

        try
        {
            await _rest.DeleteAsync($"{RealmUrl}/roles/{QlacRoles.Admin}");
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
        }

        var scopes = await _rest.GetAsync<JsonArray>($"{RealmUrl}/client-scopes");
        if (!Names(scopes).Contains("kc-admin-api"))
        {
            await _rest.PostAsync<object, object>(
                $"{RealmUrl}/client-scopes", new { name = "kc-admin-api", protocol = "openid-connect" });
        }
    }

    private async Task<string> AssertRealmIsReconciledAsync()
    {
        var realm = await _rest.GetAsync<JsonObject>(RealmUrl);
        Assert.Equal("qlac", realm!["loginTheme"]!.GetValue<string>());

        var bff = await FindClientAsync(BffClientId);
        Assert.False(bff!["directAccessGrantsEnabled"]!.GetValue<bool>());
        Assert.False(bff["serviceAccountsEnabled"]!.GetValue<bool>());

        var role = await _rest.GetAsync<JsonObject>($"{RealmUrl}/roles/{QlacRoles.Admin}");
        Assert.Equal(DefaultAdminBootstrapper.AdminRoleDescription, role!["description"]!.GetValue<string>());

        var adminApi = await FindClientAsync(AdminApiClientId);
        Assert.NotNull(adminApi);
        Assert.Equal(AdminApiClientSecret, adminApi["secret"]!.GetValue<string>());

        var realmManagement = await FindClientAsync("realm-management");
        var serviceAccount = await _rest.GetAsync<JsonObject>(
            $"{RealmUrl}/clients/{Id(adminApi)}/service-account-user");
        var mapped = await _rest.GetAsync<JsonArray>(
            $"{RealmUrl}/users/{Id(serviceAccount!)}/role-mappings/clients/{Id(realmManagement!)}");
        Assert.Equal(
            ["manage-realm", "manage-users", "query-users", "view-realm", "view-users"],
            Names(mapped).Order(StringComparer.Ordinal));

        var defaultScopes = await _rest.GetAsync<JsonArray>(
            $"{RealmUrl}/clients/{Id(adminApi)}/default-client-scopes");
        Assert.Contains("kc-admin-api", Names(defaultScopes));

        return $"{Id(role)}/{Id(adminApi)}";
    }

    private async Task<IReadOnlyList<string>> ReconcileAsync(string adminPassword)
    {
        var logger = new RecordingLogger();
        await using var services = new ServiceCollection()
            .AddHttpClient()
            .Configure<AuthOptions>(options =>
            {
                options.Authority = keycloak.BaseUrl;
                options.ClientId = BffClientId;
                options.AdminUsername = "admin";
                options.AdminPassword = adminPassword;
                options.AdminApi.ClientId = AdminApiClientId;
                options.AdminApi.ClientSecret = AdminApiClientSecret;
            })
            .BuildServiceProvider();

        await new KeycloakDevelopmentReconciler(
            services.GetRequiredService<IHttpClientFactory>(),
            services.GetRequiredService<IOptionsMonitor<AuthOptions>>(),
            logger).EnsureRealmThemeAsync();
        return logger.Messages;
    }

    private async Task SetLoginThemeAsync(string theme)
    {
        var realm = await _rest.GetAsync<JsonObject>(RealmUrl);
        realm!["loginTheme"] = theme;
        await _rest.PutAsync<JsonObject, object>(RealmUrl, realm);
    }

    private async Task<JsonObject?> FindClientAsync(string clientId) =>
        (await _rest.GetAsync<List<JsonObject>>($"{RealmUrl}/clients?clientId={clientId}"))!.SingleOrDefault();

    private static string Id(JsonObject representation) => representation["id"]!.GetValue<string>();

    private static IEnumerable<string> Names(JsonArray? representations) =>
        representations!.Select(r => r!["name"]!.GetValue<string>());

    private sealed class RecordingLogger : ILogger<KeycloakDevelopmentReconciler>
    {
        public List<string> Messages { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter) =>
            Messages.Add($"{formatter(state, exception)} {exception}");
    }
}
