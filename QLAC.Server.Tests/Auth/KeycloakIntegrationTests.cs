using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity;
using QLAC.Server.Modules.Identity.Endpoints;
using QLAC.Server.Modules.Identity.Queries;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.BuildingBlocks.Http;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using Testcontainers.Keycloak;
using Xunit;

namespace QLAC.Server.Tests.Auth;

public sealed class KeycloakFixture : IAsyncLifetime
{
    public KeycloakContainer Container { get; private set; } = null!;
    public string BaseUrl { get; private set; } = string.Empty;

    public async Task InitializeAsync()
    {
        var realmPath = Path.Combine(AppContext.BaseDirectory, "keycloak", "realms", "qlac-realm.json");
        var themeJarPath = Path.Combine(AppContext.BaseDirectory, "keycloak", "providers", "qlac-keycloak-theme.jar");
        Container = new KeycloakBuilder("quay.io/keycloak/keycloak:26.1")
            .WithBindMount(realmPath, "/opt/keycloak/data/import/qlac-realm.json")
            .WithBindMount(themeJarPath, "/opt/keycloak/providers/qlac-keycloak-theme.jar")
            .WithCommand("--import-realm")
            .Build();

        await Container.StartAsync();
        BaseUrl = Container.GetBaseAddress().TrimEnd('/');
    }

    public async Task DisposeAsync()
    {
        if (Container is not null)
        {
            await Container.DisposeAsync();
        }
    }
}

public sealed class KeycloakIntegrationTests(KeycloakFixture keycloak)
    : IClassFixture<KeycloakFixture>, IAsyncLifetime
{
    private PostgresTestDatabase _testDb = null!;
    private FakeTimeProvider _timeProvider = null!;
    private WebApplicationFactory<Program> _factory = null!;
    private string _keycloakBaseUrl => keycloak.BaseUrl;

    private const string DefaultAdminUsername = "qlac.admin";

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _timeProvider = new FakeTimeProvider(DateTimeOffset.UtcNow);

        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.UseContentRoot(AppContext.BaseDirectory);
            builder.ConfigureLogging(logging => logging.SetMinimumLevel(LogLevel.Warning));
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:Catalog"] = _testDb.ConnectionString,
                    ["Auth:Authority"] = _keycloakBaseUrl,
                    ["Auth:Realm"] = "qlac",
                    ["Auth:ClientId"] = "qlac-bff",
                    ["Auth:ClientSecret"] = "qlac-bff-dev-secret",
                    ["Auth:RequireHttpsMetadata"] = "false",
                    ["Auth:RefreshLeadTimeSeconds"] = "60",
                    ["Auth:ClockSkewSeconds"] = "30",
                    ["Auth:AdminApi:ClientId"] = "qlac-admin-api",
                    ["Auth:AdminApi:ClientSecret"] = "qlac-admin-api-dev-secret",
                    ["Auth:DefaultAdmin:Username"] = DefaultAdminUsername,
                    ["Auth:DefaultAdmin:Password"] = "Bootstrap@123",
                });
            });
            builder.ConfigureServices(services =>
            {
                services.AddSingleton<TimeProvider>(_timeProvider);
            });
        });
    }

    public async Task DisposeAsync()
    {
        if (_factory is not null)
            await _factory.DisposeAsync();
        if (_testDb is not null)
            await _testDb.DisposeAsync();
    }

    [Fact]
    public async Task Oidc_login_sets_cookie_populates_expiry_dates_refreshes_idempotently_and_expires_on_refresh_deadline()
    {
        using var appHandler = new TestCookieHandler();
        using var appClient = CreateAppClient(appHandler);
        using var kcClient = CreateKeycloakClient();

        // 1. Login via OIDC Authorization Code + PKCE
        await LoginViaKeycloakAsync(appClient, kcClient, "kt.tsc", "Qlac@123");

        var me = await GetMeAsync(appClient);
        Assert.True(me.IsAuthenticated);
        Assert.True(me.IsOnboarded);
        Assert.Equal("kt.tsc", me.Username);
        Assert.Equal(1, me.PrimaryCustodianId);
        Assert.True(me.CanEditCatalog);
        Assert.True(me.CanOperateCustody);
        Assert.NotNull(me.CsrfToken);
        Assert.NotNull(me.AccessTokenExpiresAt);
        Assert.NotNull(me.RefreshTokenExpiresAt);
        Assert.True(me.RefreshTokenExpiresAt > me.AccessTokenExpiresAt);

        // 2. CSRF enforcement on cookie-authenticated mutations
        using var noCsrfReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/catalog/certificate-templates")
        {
            Content = JsonContent.Create(new CreateCertificateTemplateRequest(
                Code: "KC-NO-CSRF",
                Version: 1,
                Name: "No CSRF",
                PromulgationDecision: "QD-1",
                ApprovedAt: new DateOnly(2026, 12, 1),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: 1,
                ManagementUnitId: 1,
                TrackingMode: "QUANTITY",
                PlyCount: 1,
                ContentMode: "BLANK")),
        };
        var noCsrfRes = await appClient.SendAsync(noCsrfReq);
        Assert.Equal(HttpStatusCode.Forbidden, noCsrfRes.StatusCode);

        // 3. Advance FakeTimeProvider into the 60s proactive refresh window -> parallel requests refresh idempotently
        var initialAccessExp = me.AccessTokenExpiresAt!.Value;
        _timeProvider.Advance(TimeSpan.FromMinutes(4).Add(TimeSpan.FromSeconds(15)));

        var parallelResults = await Task.WhenAll(
            appClient.GetAsync("/api/v1/catalog/certificate-templates"),
            appClient.GetAsync("/api/v1/custody/custodians/1/stock"),
            appClient.GetAsync("/api/v1/auth/me"));

        foreach (var res in parallelResults)
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        }

        var refreshedMe = await GetMeAsync(appClient);
        Assert.True(refreshedMe.IsAuthenticated);
        Assert.True(refreshedMe.AccessTokenExpiresAt > initialAccessExp);

        // 4. Advance FakeTimeProvider past refreshTokenExpiresAt -> session rejected with 401
        _timeProvider.SetUtcNow(refreshedMe.RefreshTokenExpiresAt!.Value.AddSeconds(10));
        var expiredRes = await appClient.GetAsync("/api/v1/custody/custodians/1/stock");
        Assert.Equal(HttpStatusCode.Unauthorized, expiredRes.StatusCode);
    }

    [Fact]
    public async Task Invalid_password_is_rejected_by_keycloak()
    {
        using var appHandler = new TestCookieHandler();
        using var appClient = CreateAppClient(appHandler);
        using var kcClient = CreateKeycloakClient();

        var loginChallenge = await appClient.GetAsync("/api/v1/auth/login?returnUrl=/");
        Assert.True(
            loginChallenge.StatusCode == HttpStatusCode.Redirect,
            $"Expected 302 but got {(int)loginChallenge.StatusCode}: {await loginChallenge.Content.ReadAsStringAsync()}");

        var kcPage = await kcClient.GetAsync(loginChallenge.Headers.Location!);
        var html = await kcPage.Content.ReadAsStringAsync();
        Assert.Contains("kcContext.themeName = \"qlac\"", html);
        var actionUrl = ExtractKeycloakActionUrl(html, "loginAction");

        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["username"] = "kt.tsc",
            ["password"] = "WrongPassword!",
        });
        var postResult = await kcClient.PostAsync(actionUrl, form);
        var failureHtml = await postResult.Content.ReadAsStringAsync();
        Assert.True(
            postResult.StatusCode == HttpStatusCode.OK,
            $"Expected 200 but got {(int)postResult.StatusCode}: {failureHtml}");
        Assert.Contains("Tên đăng nhập hoặc mật khẩu không chính xác.", failureHtml);

        var me = await GetMeAsync(appClient);
        Assert.False(me.IsAuthenticated);
    }

    [Fact]
    public async Task Self_registration_creates_unonboarded_user_then_admin_onboarding_unlocks_scoped_custody_and_logout_revokes_session()
    {
        using var appHandler = new TestCookieHandler();
        using var appClient = CreateAppClient(appHandler);
        using var kcClient = CreateKeycloakClient();

        var uniqueUser = $"reg.{Guid.NewGuid():N}"[..16];

        // 1. Self-register via /api/v1/auth/register
        var regChallenge = await appClient.GetAsync("/api/v1/auth/register?returnUrl=/");
        Assert.True(
            regChallenge.StatusCode == HttpStatusCode.Redirect,
            $"Expected 302 but got {(int)regChallenge.StatusCode}: {await regChallenge.Content.ReadAsStringAsync()}");
        Assert.Contains("/protocol/openid-connect/registrations", regChallenge.Headers.Location!.ToString());

        var regPage = await kcClient.GetAsync(regChallenge.Headers.Location!);
        var regHtml = await regPage.Content.ReadAsStringAsync();
        Assert.Contains("kcContext.themeName = \"qlac\"", regHtml);
        Assert.Contains("kcContext.pageId = \"register.ftl\"", regHtml);
        var regAction = ExtractKeycloakActionUrl(regHtml, "registrationAction");

        using var regForm = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["firstName"] = "New",
            ["lastName"] = "Operator",
            ["email"] = $"{uniqueUser}@qlac.local",
            ["username"] = uniqueUser,
            ["password"] = "Qlac@1234",
            ["password-confirm"] = "Qlac@1234",
        });
        var regSubmit = await kcClient.PostAsync(regAction, regForm);
        await CompleteOidcCallbackAsync(appClient, regSubmit);

        var me = await GetMeAsync(appClient);
        Assert.True(me.IsAuthenticated);
        Assert.False(me.IsOnboarded);
        Assert.Equal(uniqueUser, me.Username);
        Assert.Empty(me.Roles);
        Assert.Empty(me.AllowedCustodianIds);

        // Un-onboarded user gets 403 on business endpoints
        var blockedStock = await appClient.GetAsync("/api/v1/custody/custodians/2/stock");
        Assert.Equal(HttpStatusCode.Forbidden, blockedStock.StatusCode);

        // 2. Admin assigns custody_operator + custodian_id=2 in Keycloak
        await OnboardKeycloakUserAsync(uniqueUser, custodianId: 2, roleName: QlacRoles.CustodyOperator);

        // Advance into refresh window so BFF cookie fetches updated claims from Keycloak
        _timeProvider.Advance(TimeSpan.FromMinutes(4).Add(TimeSpan.FromSeconds(15)));
        var onboardedMe = await GetMeAsync(appClient);
        Assert.True(onboardedMe.IsOnboarded);
        Assert.True(onboardedMe.CanOperateCustody);
        Assert.False(onboardedMe.CanEditCatalog);
        Assert.Contains(2L, onboardedMe.AllowedCustodianIds);

        // Can read custodian #2 stock, blocked from #1
        Assert.Equal(HttpStatusCode.OK, (await appClient.GetAsync("/api/v1/custody/custodians/2/stock")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await appClient.GetAsync("/api/v1/custody/custodians/1/stock")).StatusCode);

        // Seed reference unit and test CSRF + custody write with server-stamped RecordedBy
        long unitId, tplId;
        await using (var db = _testDb.CreateCatalogContext())
        {
            var unit = new PackagingUnit { Name = "Quyển-KC" };
            db.PackagingUnits.Add(unit);
            await db.SaveChangesAsync();
            unitId = unit.Id;

            var tpl = new PublicationTemplate
            {
                Code = "KC-TPL-01",
                Version = 1,
                Name = "KC Qty Template",
                ItemKind = "CERTIFICATE",
                Status = "ACTIVE",
                OwnershipScope = "HQ_SHARED",
                DistributionUnitId = unitId,
                ManagementUnitId = unitId,
                ApprovedAt = new DateOnly(2026, 12, 1),
                PromulgationDecision = "QD-KC",
                CertificateDetail = new CertificateTemplateDetail
                {
                    TrackingMode = "QUANTITY",
                    PlyCount = 1,
                    ContentMode = "BLANK",
                },
            };
            db.PublicationTemplates.Add(tpl);
            await db.SaveChangesAsync();
            tplId = tpl.Id;
        }

        using var receiptReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/custody/stock-receipts")
        {
            Content = JsonContent.Create(new RecordStockReceiptRequest(
                Code: "PN-KC-01",
                ReceivingCustodianId: 2,
                ReceivedOn: new DateOnly(2026, 12, 5),
                RecordedBy: null,
                Lines: [new StockReceiptLineInput(tplId, 5, unitId, 1000m)])),
        };
        receiptReq.Headers.Add("X-CSRF-TOKEN", onboardedMe.CsrfToken!);
        var receiptRes = await appClient.SendAsync(receiptReq);
        Assert.Equal(HttpStatusCode.Created, receiptRes.StatusCode);

        // 3. Logout clears local cookie and returns Keycloak logoutUrl
        using var logoutReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout?returnUrl=/");
        logoutReq.Headers.Add("X-CSRF-TOKEN", onboardedMe.CsrfToken!);
        var logoutRes = await appClient.SendAsync(logoutReq);
        Assert.Equal(HttpStatusCode.OK, logoutRes.StatusCode);

        var logoutPayload = await logoutRes.Content.ReadFromJsonAsync<ApiResponse<LogoutResponse>>();
        Assert.NotNull(logoutPayload?.Data?.LogoutUrl);

        // Follow RP-initiated logout at Keycloak
        var kcLogout = await kcClient.GetAsync(logoutPayload!.Data!.LogoutUrl);
        Assert.Equal(HttpStatusCode.Redirect, kcLogout.StatusCode);

        var afterLogoutMe = await GetMeAsync(appClient);
        Assert.False(afterLogoutMe.IsAuthenticated);
    }

    [Fact]
    public async Task Bearer_jwt_authenticates_api_calls_and_rejects_tampered_tokens()
    {
        using var kcHttp = new HttpClient();
        var tokenJson = await new RestClient(kcHttp).PostFormAsync<JsonElement>(
            $"{_keycloakBaseUrl}/realms/qlac/protocol/openid-connect/token",
            new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = "qlac-api-cli",
                ["client_secret"] = "qlac-api-cli-dev-secret",
                ["username"] = "kt.tsc",
                ["password"] = "Qlac@123",
            });
        var accessToken = tokenJson!.GetProperty("access_token").GetString()!;

        using var apiClient = _factory.CreateClient();
        apiClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        var templatesRes = await apiClient.GetAsync("/api/v1/catalog/certificate-templates");
        Assert.Equal(HttpStatusCode.OK, templatesRes.StatusCode);

        // Tampered signature -> 401
        apiClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken + "tamper");
        var tamperedRes = await apiClient.GetAsync("/api/v1/catalog/certificate-templates");
        Assert.Equal(HttpStatusCode.Unauthorized, tamperedRes.StatusCode);
    }

    [Fact]
    public async Task Default_admin_is_bootstrapped_idempotently_with_temporary_password()
    {
        // Startup has already run the bootstrapper once; run it again to prove idempotency.
        using (_factory.CreateClient())
        {
        }

        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<DefaultAdminBootstrapper>().EnsureDefaultAdminAsync();
        }

        using var adminHttp = await CreateMasterAdminClientAsync();
        var users = await adminHttp.GetFromJsonAsync<JsonElement[]>(
            $"{_keycloakBaseUrl}/admin/realms/qlac/users?username={DefaultAdminUsername}&exact=true");
        var user = Assert.Single(users!);
        Assert.True(user.GetProperty("enabled").GetBoolean());
        Assert.Contains("UPDATE_PASSWORD",
            user.GetProperty("requiredActions").EnumerateArray().Select(a => a.GetString()));

        var userId = user.GetProperty("id").GetString();
        var roles = await adminHttp.GetFromJsonAsync<JsonElement[]>(
            $"{_keycloakBaseUrl}/admin/realms/qlac/users/{userId}/role-mappings/realm");
        Assert.Contains(QlacRoles.Admin, roles!.Select(r => r.GetProperty("name").GetString()));

        var profile = await adminHttp.GetFromJsonAsync<JsonElement>($"{_keycloakBaseUrl}/admin/realms/qlac/users/profile");
        Assert.True(profile.TryGetProperty("unmanagedAttributePolicy", out _));
    }

    [Fact]
    public async Task Admin_lists_filters_and_views_users_through_keycloak_while_non_admins_are_forbidden()
    {
        using var appClient = _factory.CreateClient();

        // kt.tsc holds business roles but not admin.
        appClient.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await GetCliAccessTokenAsync("kt.tsc"));
        Assert.Equal(HttpStatusCode.Forbidden, (await appClient.GetAsync("/api/v1/admin/users")).StatusCode);

        await GrantRealmRoleAsync("qldl.vungtau", QlacRoles.Admin);
        appClient.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await GetCliAccessTokenAsync("qldl.vungtau"));

        // Role filter + search: only custody operators whose username/email/name contain "angiang".
        var byRole = await GetEnvelopeAsync<PagedList<UserSummary>>(
            appClient, "/api/v1/admin/users?role=custody_operator&search=angiang");
        Assert.Equal(2, byRole.TotalCount);
        Assert.Equal(["pkt01.angiang", "qldl.angiang"], byRole.Items.Select(u => u.Username).ToArray());
        var branchOperator = byRole.Items.Single(u => u.Username == "qldl.angiang");
        Assert.Equal([QlacRoles.CatalogEditor, QlacRoles.CustodyOperator], branchOperator.Roles);
        Assert.Equal(2, branchOperator.PrimaryCustodianId);
        Assert.True(branchOperator.IsOnboarded);

        // Keycloak-side paging: three users contain "qldl", two per page.
        var firstPage = await GetEnvelopeAsync<PagedList<UserSummary>>(appClient, "/api/v1/admin/users?search=qldl&pageSize=2");
        Assert.Equal((3L, 2), (firstPage.TotalCount, firstPage.Items.Count));
        var secondPage = await GetEnvelopeAsync<PagedList<UserSummary>>(appClient, "/api/v1/admin/users?search=qldl&pageSize=2&page=2");
        Assert.Single(secondPage.Items);
        var vungTau = Assert.Single(
            firstPage.Items.Concat(secondPage.Items), u => u.Username == "qldl.vungtau");
        Assert.Contains(QlacRoles.Admin, vungTau.Roles);

        // Detail carries the custodian attributes.
        var subDept = byRole.Items.Single(u => u.Username == "pkt01.angiang");
        var detail = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{subDept.Id}");
        Assert.Equal([QlacRoles.CustodyOperator], detail.Roles);
        Assert.Equal(101, detail.PrimaryCustodianId);
        Assert.Equal([101L], detail.AllowedCustodianIds);
        Assert.True(detail.IsOnboarded);

        Assert.Equal(HttpStatusCode.NotFound,
            (await appClient.GetAsync($"/api/v1/admin/users/{Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await appClient.GetAsync("/api/v1/admin/users?role=superuser")).StatusCode);
    }

    [Fact]
    public async Task Admin_assigns_business_roles_to_a_new_user_but_never_admin()
    {
        var username = $"role.{Guid.NewGuid():N}"[..16];
        var userId = await CreateRealmUserAsync(username);

        using var appClient = _factory.CreateClient();
        appClient.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await GetCliAccessTokenAsync("kt.tsc"));
        Assert.Equal(HttpStatusCode.Forbidden,
            (await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
                new { roles = new[] { QlacRoles.CatalogEditor } })).StatusCode);

        await GrantRealmRoleAsync("qldl.vungtau", QlacRoles.Admin);
        appClient.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await GetCliAccessTokenAsync("qldl.vungtau"));

        var fresh = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Empty(fresh.Roles);
        Assert.False(fresh.IsOnboarded);

        var granted = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
            new { roles = new[] { QlacRoles.CatalogEditor, QlacRoles.CustodyOperator } });
        Assert.Equal(HttpStatusCode.NoContent, granted.StatusCode);
        var afterGrant = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal([QlacRoles.CatalogEditor, QlacRoles.CustodyOperator], afterGrant.Roles);

        // The role set is replaced, not merged.
        var narrowed = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
            new { roles = new[] { QlacRoles.CustodyOperator } });
        Assert.Equal(HttpStatusCode.NoContent, narrowed.StatusCode);
        var afterNarrow = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal([QlacRoles.CustodyOperator], afterNarrow.Roles);

        // Admin cannot be granted, and unknown roles are rejected; nothing changes.
        var adminAttempt = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
            new { roles = new[] { QlacRoles.CustodyOperator, QlacRoles.Admin } });
        Assert.Equal(HttpStatusCode.BadRequest, adminAttempt.StatusCode);
        Assert.Contains("AdminRoleNotAssignable", await adminAttempt.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest,
            (await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
                new { roles = new[] { "superuser" } })).StatusCode);
        var unchanged = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal([QlacRoles.CustodyOperator], unchanged.Roles);

        // Clearing business roles leaves an existing admin role alone.
        await GrantRealmRoleAsync(username, QlacRoles.Admin);
        var cleared = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles", new { roles = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.NoContent, cleared.StatusCode);
        var afterClear = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal([QlacRoles.Admin], afterClear.Roles);

        Assert.Equal(HttpStatusCode.NotFound,
            (await appClient.PutAsJsonAsync($"/api/v1/admin/users/{Guid.NewGuid()}/roles",
                new { roles = new[] { QlacRoles.CatalogEditor } })).StatusCode);
    }

    [Fact]
    public async Task Direct_post_login_and_register_endpoints_are_not_exposed_on_bff()
    {
        using var appClient = _factory.CreateClient();

        var postLogin = await appClient.PostAsJsonAsync("/api/v1/auth/login", new { username = "kt.tsc", password = "Qlac@123" });
        Assert.Equal(HttpStatusCode.MethodNotAllowed, postLogin.StatusCode);

        var postRegister = await appClient.PostAsJsonAsync("/api/v1/auth/register", new { username = "new.user" });
        Assert.Equal(HttpStatusCode.MethodNotAllowed, postRegister.StatusCode);
    }

    private HttpClient CreateAppClient(TestCookieHandler handler)
    {
        var baseAddress = _factory.Server.BaseAddress ?? new Uri("http://localhost");
        var client = _factory.CreateDefaultClient(handler);
        client.BaseAddress = baseAddress;
        return client;
    }

    private static HttpClient CreateKeycloakClient()
    {
        var handler = new TestCookieHandler
        {
            InnerHandler = new HttpClientHandler
            {
                UseCookies = false,
                AllowAutoRedirect = false,
            },
        };
        return new HttpClient(handler);
    }

    private async Task LoginViaKeycloakAsync(HttpClient appClient, HttpClient kcClient, string username, string password)
    {
        var challenge = await appClient.GetAsync("/api/v1/auth/login?returnUrl=/");
        Assert.True(
            challenge.StatusCode == HttpStatusCode.Redirect,
            $"Expected 302 but got {(int)challenge.StatusCode}: {await challenge.Content.ReadAsStringAsync()}");

        var kcPage = await kcClient.GetAsync(challenge.Headers.Location!);
        var html = await kcPage.Content.ReadAsStringAsync();
        Assert.Contains("kcContext.themeName = \"qlac\"", html);
        var actionUrl = ExtractKeycloakActionUrl(html, "loginAction");

        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["username"] = username,
            ["password"] = password,
        });
        var submit = await kcClient.PostAsync(actionUrl, form);
        await CompleteOidcCallbackAsync(appClient, submit);
    }

    private static async Task CompleteOidcCallbackAsync(HttpClient appClient, HttpResponseMessage keycloakResponse)
    {
        if (keycloakResponse.StatusCode == HttpStatusCode.Redirect && keycloakResponse.Headers.Location is { } redirectUri)
        {
            var callbackRes = await appClient.GetAsync(redirectUri.PathAndQuery);
            Assert.Equal(HttpStatusCode.Redirect, callbackRes.StatusCode);
            return;
        }

        Assert.Equal(HttpStatusCode.OK, keycloakResponse.StatusCode);
        var html = await keycloakResponse.Content.ReadAsStringAsync();
        var action = new Uri(ExtractFormAction(html));

        var fields = new Dictionary<string, string>();
        foreach (Match m in Regex.Matches(html, @"<INPUT\s+TYPE=""HIDDEN""\s+NAME=""([^""]+)""\s+VALUE=""([^""]*)""", RegexOptions.IgnoreCase))
        {
            fields[WebUtility.HtmlDecode(m.Groups[1].Value)] = WebUtility.HtmlDecode(m.Groups[2].Value);
        }

        Assert.True(fields.ContainsKey("code"), "Expected OIDC authorization code in form_post response.");
        using var form = new FormUrlEncodedContent(fields);
        var postRes = await appClient.PostAsync(action.PathAndQuery, form);
        Assert.Equal(HttpStatusCode.Redirect, postRes.StatusCode);
    }

    private static async Task<CurrentUserResponse> GetMeAsync(HttpClient appClient)
    {
        var res = await appClient.GetAsync("/api/v1/auth/me");
        res.EnsureSuccessStatusCode();
        var envelope = await res.Content.ReadFromJsonAsync<ApiResponse<CurrentUserResponse>>();
        return envelope!.Data!;
    }

    private async Task<string> GetCliAccessTokenAsync(string username)
    {
        using var kcHttp = new HttpClient();
        var tokenJson = await new RestClient(kcHttp).PostFormAsync<JsonElement>(
            $"{_keycloakBaseUrl}/realms/qlac/protocol/openid-connect/token",
            new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = "qlac-api-cli",
                ["client_secret"] = "qlac-api-cli-dev-secret",
                ["username"] = username,
                ["password"] = "Qlac@123",
            });
        return tokenJson.GetProperty("access_token").GetString()!;
    }

    private static async Task<T> GetEnvelopeAsync<T>(HttpClient client, string url)
    {
        var res = await client.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var envelope = await res.Content.ReadFromJsonAsync<ApiResponse<T>>();
        return envelope!.Data!;
    }

    private async Task<HttpClient> CreateMasterAdminClientAsync()
    {
        var adminHttp = new HttpClient();
        var adminToken = (await new RestClient(adminHttp).PostFormAsync<JsonElement>(
            $"{_keycloakBaseUrl}/realms/master/protocol/openid-connect/token",
            new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = "admin-cli",
                ["username"] = "admin",
                ["password"] = "admin",
            }))!.GetProperty("access_token").GetString()!;
        adminHttp.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminToken);
        return adminHttp;
    }

    private async Task<string> CreateRealmUserAsync(string username)
    {
        using var adminHttp = await CreateMasterAdminClientAsync();
        var res = await adminHttp.PostAsJsonAsync($"{_keycloakBaseUrl}/admin/realms/qlac/users", new
        {
            username,
            email = $"{username}@qlac.local",
            firstName = "Role",
            lastName = "Test",
            enabled = true,
        });
        res.EnsureSuccessStatusCode();
        return res.Headers.Location!.Segments[^1];
    }

    private async Task GrantRealmRoleAsync(string username, string roleName)
    {
        using var adminHttp = await CreateMasterAdminClientAsync();
        var users = await adminHttp.GetFromJsonAsync<JsonElement[]>(
            $"{_keycloakBaseUrl}/admin/realms/qlac/users?username={Uri.EscapeDataString(username)}&exact=true");
        var userId = Assert.Single(users!).GetProperty("id").GetString()!;
        var role = await adminHttp.GetFromJsonAsync<JsonElement>($"{_keycloakBaseUrl}/admin/realms/qlac/roles/{roleName}");
        var res = await adminHttp.PostAsJsonAsync(
            $"{_keycloakBaseUrl}/admin/realms/qlac/users/{userId}/role-mappings/realm", new[] { role });
        res.EnsureSuccessStatusCode();
    }

    private async Task OnboardKeycloakUserAsync(string username, long custodianId, string roleName)
    {
        using var adminHttp = new HttpClient();
        var adminToken = (await new RestClient(adminHttp).PostFormAsync<JsonElement>(
            $"{_keycloakBaseUrl}/realms/master/protocol/openid-connect/token",
            new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = "admin-cli",
                ["username"] = "admin",
                ["password"] = "admin",
            }))!.GetProperty("access_token").GetString()!;
        adminHttp.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminToken);

        // Ensure Keycloak 26 declarative user profile allows custom custodian attributes via Admin API
        var profile = await adminHttp.GetFromJsonAsync<Dictionary<string, object>>($"{_keycloakBaseUrl}/admin/realms/qlac/users/profile");
        if (profile is not null)
        {
            profile["unmanagedAttributePolicy"] = "ENABLED";
            var profileRes = await adminHttp.PutAsJsonAsync($"{_keycloakBaseUrl}/admin/realms/qlac/users/profile", profile);
            profileRes.EnsureSuccessStatusCode();
        }

        var users = await adminHttp.GetFromJsonAsync<JsonElement[]>($"{_keycloakBaseUrl}/admin/realms/qlac/users?username={Uri.EscapeDataString(username)}&exact=true");
        var user = Assert.Single(users!);
        var userId = user.GetProperty("id").GetString()!;

        var updateRes = await adminHttp.PutAsJsonAsync($"{_keycloakBaseUrl}/admin/realms/qlac/users/{userId}", new
        {
            attributes = new Dictionary<string, string[]>
            {
                ["custodian_id"] = [custodianId.ToString()],
                ["allowed_custodian_ids"] = [custodianId.ToString()],
            },
        });
        updateRes.EnsureSuccessStatusCode();

        var role = await adminHttp.GetFromJsonAsync<JsonElement>($"{_keycloakBaseUrl}/admin/realms/qlac/roles/{roleName}");
        var roleAssignRes = await adminHttp.PostAsJsonAsync(
            $"{_keycloakBaseUrl}/admin/realms/qlac/users/{userId}/role-mappings/realm",
            new[] { role });
        roleAssignRes.EnsureSuccessStatusCode();
    }

    private static string ExtractKeycloakActionUrl(string html, string kcContextUrlProperty)
    {
        var kcMatch = Regex.Match(
            html,
            $@"""{Regex.Escape(kcContextUrlProperty)}""\s*:\s*""((?:\\.|[^""\\])*)""",
            RegexOptions.CultureInvariant);
        if (kcMatch.Success)
        {
            var unescaped = JsonSerializer.Deserialize<string>($"\"{kcMatch.Groups[1].Value}\"")!;
            return WebUtility.HtmlDecode(unescaped);
        }

        return ExtractFormAction(html);
    }

    private static string ExtractFormAction(string html)
    {
        var match = Regex.Match(html, @"action=""([^""]+)""", RegexOptions.IgnoreCase);
        Assert.True(match.Success, "Expected HTML form action in Keycloak response.");
        return WebUtility.HtmlDecode(match.Groups[1].Value);
    }

    private sealed class TestCookieHandler : DelegatingHandler
    {
        private readonly Dictionary<string, string> _cookies = new(StringComparer.Ordinal);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (_cookies.Count > 0)
            {
                request.Headers.Remove("Cookie");
                request.Headers.TryAddWithoutValidation(
                    "Cookie",
                    string.Join("; ", _cookies.Select(kv => $"{kv.Key}={kv.Value}")));
            }

            var response = await base.SendAsync(request, cancellationToken);
            if (response.Headers.TryGetValues("Set-Cookie", out var setCookies))
            {
                foreach (var header in setCookies)
                {
                    var nameValue = header.Split(';', 2)[0];
                    var eqIndex = nameValue.IndexOf('=');
                    if (eqIndex <= 0) continue;
                    var name = nameValue[..eqIndex].Trim();
                    var value = nameValue[(eqIndex + 1)..].Trim();
                    if (string.IsNullOrEmpty(value) || header.Contains("expires=Thu, 01 Jan 1970", StringComparison.OrdinalIgnoreCase))
                    {
                        _cookies.Remove(name);
                    }
                    else
                    {
                        _cookies[name] = value;
                    }
                }
            }

            return response;
        }
    }
}
