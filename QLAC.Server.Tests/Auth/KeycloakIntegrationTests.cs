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
using QLAC.Server.Modules.Identity.Data;
using QLAC.Server.Modules.Identity.Models;
using QLAC.Server.Modules.Identity.Queries;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.BuildingBlocks.Http;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using Testcontainers.Keycloak;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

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
    private const string UserPassword = "Qlac@123";
    private static readonly string[] OfficerRoles = [TestRoles.CatalogEditor, TestRoles.CustodyOperator];

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _timeProvider = new FakeTimeProvider(DateTimeOffset.UtcNow);
        var redisConnectionString = await RedisTestServer.GetConnectionStringAsync();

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
                    ["ConnectionStrings:Redis"] = redisConnectionString,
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
        var officer = await CreateRealmUserAsync(Headquarters, OfficerRoles);

        await LoginViaKeycloakAsync(appClient, kcClient, officer.Username, UserPassword);

        var me = await GetMeAsync(appClient);
        Assert.True(me.IsAuthenticated);
        Assert.True(me.IsOnboarded);
        Assert.Equal((officer.Id, officer.Username), (me.UserId, me.Username));
        Assert.Equal(Headquarters, me.PrimaryCustodianId);
        Assert.Contains(Permissions.CatalogWrite, me.Permissions.Keys);
        Assert.Contains(Permissions.StockReceive, me.Permissions.Keys);
        Assert.NotNull(me.CsrfToken);
        Assert.NotNull(me.AccessTokenExpiresAt);
        Assert.NotNull(me.RefreshTokenExpiresAt);
        Assert.True(me.RefreshTokenExpiresAt > me.AccessTokenExpiresAt);

        using var noCsrfReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/catalog/certificate-templates")
        {
            Content = JsonContent.Create(new CreateCertificateTemplateRequest(
                Code: "KC-NO-CSRF",
                Version: 1,
                Name: "No CSRF",
                PromulgationDecision: "QD-1",
                ApprovedAt: new DateOnly(2026, 12, 1),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: TestIds.Missing,
                ManagementUnitId: TestIds.Missing,
                TrackingMode: "QUANTITY",
                PlyCount: 1,
                ContentMode: "BLANK")),
        };
        var noCsrfRes = await appClient.SendAsync(noCsrfReq);
        Assert.Equal(HttpStatusCode.Forbidden, noCsrfRes.StatusCode);

        var initialAccessExp = me.AccessTokenExpiresAt!.Value;
        _timeProvider.Advance(TimeSpan.FromMinutes(4).Add(TimeSpan.FromSeconds(15)));

        var parallelResults = await Task.WhenAll(
            appClient.GetAsync("/api/v1/catalog/certificate-templates"),
            appClient.GetAsync($"/api/v1/custody/custodians/{Headquarters}/stock"),
            appClient.GetAsync("/api/v1/auth/me"));

        foreach (var res in parallelResults)
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        }

        var refreshedMe = await GetMeAsync(appClient);
        Assert.True(refreshedMe.IsAuthenticated);
        Assert.True(refreshedMe.AccessTokenExpiresAt > initialAccessExp);

        _timeProvider.SetUtcNow(refreshedMe.RefreshTokenExpiresAt!.Value.AddSeconds(10));
        var expiredRes = await appClient.GetAsync($"/api/v1/custody/custodians/{Headquarters}/stock");
        Assert.Equal(HttpStatusCode.Unauthorized, expiredRes.StatusCode);
    }

    [Fact]
    public async Task Session_cookie_holds_only_an_id_that_stops_working_after_logout()
    {
        using var appHandler = new TestCookieHandler();
        using var appClient = CreateAppClient(appHandler);
        using var kcClient = CreateKeycloakClient();
        var officer = await CreateRealmUserAsync(Headquarters, OfficerRoles);
        await LoginViaKeycloakAsync(appClient, kcClient, officer.Username, UserPassword);
        var me = await GetMeAsync(appClient);

        var sessionCookies = appHandler.CookiesNamed(".QLAC.Session");
        var sessionCookie = Assert.Single(sessionCookies);
        Assert.InRange(sessionCookie.Value.Length, 1, 500);

        using var copiedClient = CreateAppClient(new TestCookieHandler());
        copiedClient.DefaultRequestHeaders.Add("Cookie", $"{sessionCookie.Key}={sessionCookie.Value}");
        Assert.Equal(officer.Username, (await GetMeAsync(copiedClient)).Username);

        using var logoutReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout?returnUrl=/");
        logoutReq.Headers.Add("X-CSRF-TOKEN", me.CsrfToken!);
        Assert.Equal(HttpStatusCode.OK, (await appClient.SendAsync(logoutReq)).StatusCode);

        var copiedRes = await copiedClient.GetAsync($"/api/v1/custody/custodians/{Headquarters}/stock");
        Assert.Equal(HttpStatusCode.Unauthorized, copiedRes.StatusCode);
    }

    [Fact]
    public async Task Users_signing_in_at_the_same_time_each_keep_their_own_session()
    {
        var officers = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => CreateRealmUserAsync(Headquarters, OfficerRoles)));
        var browsers = await Task.WhenAll(officers.Select(officer => SignInWithNewBrowserAsync(officer.Username)));

        Assert.Equal(officers.Length, browsers.Select(browser => browser.SessionCookie).Distinct().Count());
        Assert.Equal(officers.Select(officer => officer.Username), await GetUsernamesAsync(browsers));

        _timeProvider.Advance(TimeSpan.FromMinutes(4).Add(TimeSpan.FromSeconds(15)));
        Assert.Equal(officers.Select(officer => officer.Username), await GetUsernamesAsync(browsers));

        var half = officers.Length / 2;
        var logouts = await Task.WhenAll(browsers.Take(half).Select(LogoutAsync));
        Assert.All(logouts, status => Assert.Equal(HttpStatusCode.OK, status));

        string?[] stillSignedIn = [.. Enumerable.Repeat<string?>(null, half), .. officers.Skip(half).Select(officer => officer.Username)];
        Assert.Equal(stillSignedIn.AsEnumerable(), await GetUsernamesAsync(browsers));
    }

    [Fact]
    public async Task One_user_signing_in_from_several_browsers_at_once_can_leave_one_without_losing_the_others()
    {
        var officer = await CreateRealmUserAsync(Headquarters, OfficerRoles);
        var browsers = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => SignInWithNewBrowserAsync(officer.Username)));

        Assert.Equal(browsers.Length, browsers.Select(browser => browser.SessionCookie).Distinct().Count());

        Assert.Equal(HttpStatusCode.OK, await LogoutAsync(browsers[0]));
        string?[] stillSignedIn = [null, .. Enumerable.Repeat(officer.Username, browsers.Length - 1)];
        Assert.Equal(stillSignedIn.AsEnumerable(), await GetUsernamesAsync(browsers));
    }

    [Fact]
    public async Task Invalid_password_is_rejected_by_keycloak()
    {
        using var appHandler = new TestCookieHandler();
        using var appClient = CreateAppClient(appHandler);
        using var kcClient = CreateKeycloakClient();
        var officer = await CreateRealmUserAsync(Headquarters, OfficerRoles);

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
            ["username"] = officer.Username,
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
    public async Task Self_registration_creates_unonboarded_user_then_a_role_and_a_unit_unlock_only_that_unit_and_logout_revokes_session()
    {
        using var appHandler = new TestCookieHandler();
        using var appClient = CreateAppClient(appHandler);
        using var kcClient = CreateKeycloakClient();

        var uniqueUser = UniqueName("reg.");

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

        var blockedStock = await appClient.GetAsync($"/api/v1/custody/custodians/{CompanyA}/stock");
        Assert.Equal(HttpStatusCode.Forbidden, blockedStock.StatusCode);

        await GrantRealmRolesAsync(me.UserId!, TestRoles.CustodyOperator);

        _timeProvider.Advance(TimeSpan.FromMinutes(4).Add(TimeSpan.FromSeconds(15)));
        var roleOnlyMe = await GetMeAsync(appClient);
        Assert.False(roleOnlyMe.IsOnboarded);
        Assert.Null(roleOnlyMe.PrimaryCustodianId);
        Assert.Equal(HttpStatusCode.Forbidden, (await appClient.GetAsync($"/api/v1/custody/custodians/{Headquarters}/stock")).StatusCode);

        using (var admin = await CreateBearerClientAsync(await CreateAdminAsync()))
        {
            Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync(
                $"/api/v1/admin/users/{roleOnlyMe.UserId}/custodian", new { custodianId = CompanyA })).StatusCode);
        }

        _timeProvider.Advance(TimeSpan.FromMinutes(5));
        var onboardedMe = await GetMeAsync(appClient);
        Assert.True(onboardedMe.IsOnboarded);
        Assert.Contains(Permissions.StockReceive, onboardedMe.Permissions.Keys);
        Assert.DoesNotContain(Permissions.CatalogWrite, onboardedMe.Permissions.Keys);
        Assert.Equal([CompanyA], onboardedMe.ViewableCustodianIds);
        Assert.Equal([CompanyA], onboardedMe.AllowedCustodianIds);
        Assert.Equal(CompanyA, onboardedMe.PrimaryCustodianId);

        Assert.Equal(HttpStatusCode.OK, (await appClient.GetAsync($"/api/v1/custody/custodians/{CompanyA}/stock")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await appClient.GetAsync($"/api/v1/custody/custodians/{Headquarters}/stock")).StatusCode);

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
                ReceivingCustodianId: CompanyA,
                ReceivedOn: new DateOnly(2026, 12, 5),
                RecordedBy: null,
                Lines: [new StockReceiptLineInput(tplId, 5, unitId, 1000m, await _testDb.AddPrintBatchAsync(tplId, 5))])),
        };
        receiptReq.Headers.Add("X-CSRF-TOKEN", onboardedMe.CsrfToken!);
        var receiptRes = await appClient.SendAsync(receiptReq);
        Assert.Equal(HttpStatusCode.Created, receiptRes.StatusCode);

        using var logoutReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout?returnUrl=/");
        logoutReq.Headers.Add("X-CSRF-TOKEN", onboardedMe.CsrfToken!);
        var logoutRes = await appClient.SendAsync(logoutReq);
        Assert.Equal(HttpStatusCode.OK, logoutRes.StatusCode);

        var logoutPayload = await logoutRes.Content.ReadFromJsonAsync<ApiResponse<LogoutResponse>>();
        Assert.NotNull(logoutPayload?.Data?.LogoutUrl);

        var kcLogout = await kcClient.GetAsync(logoutPayload!.Data!.LogoutUrl);
        Assert.Equal(HttpStatusCode.Redirect, kcLogout.StatusCode);

        var afterLogoutMe = await GetMeAsync(appClient);
        Assert.False(afterLogoutMe.IsAuthenticated);
    }

    [Fact]
    public async Task Bearer_jwt_authenticates_api_calls_and_rejects_tampered_tokens()
    {
        var officer = await CreateRealmUserAsync(Headquarters, OfficerRoles);
        var accessToken = await GetCliAccessTokenAsync(officer.Username);

        using var apiClient = _factory.CreateClient();
        apiClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        var templatesRes = await apiClient.GetAsync("/api/v1/catalog/certificate-templates");
        Assert.Equal(HttpStatusCode.OK, templatesRes.StatusCode);

        apiClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken + "tamper");
        var tamperedRes = await apiClient.GetAsync("/api/v1/catalog/certificate-templates");
        Assert.Equal(HttpStatusCode.Unauthorized, tamperedRes.StatusCode);
    }

    [Fact]
    public async Task Default_admin_is_bootstrapped_idempotently_with_temporary_password()
    {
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
        Assert.Equal("ADMIN_EDIT", profile.GetProperty("unmanagedAttributePolicy").GetString());
    }

    [Fact]
    public async Task Admin_lists_filters_and_views_users_through_keycloak_while_non_admins_are_forbidden()
    {
        var tag = UniqueName("list.");
        var admin = await CreateRealmUserAsync(null, [QlacRoles.Admin], $"{tag}.admin");
        var company = await CreateRealmUserAsync(CompanyA, OfficerRoles, $"{tag}.company");
        var department = await CreateRealmUserAsync(DepartmentA, [TestRoles.CustodyOperator], $"{tag}.department");

        using var officerClient = await CreateBearerClientAsync(company);
        Assert.Equal(HttpStatusCode.Forbidden, (await officerClient.GetAsync("/api/v1/admin/users")).StatusCode);

        using var appClient = await CreateBearerClientAsync(admin);
        var byRole = await GetEnvelopeAsync<PagedList<UserSummary>>(
            appClient, $"/api/v1/admin/users?role={TestRoles.CustodyOperator}&search={tag}");
        Assert.Equal(2, byRole.TotalCount);
        Assert.Equal([company.Id, department.Id], byRole.Items.Select(u => u.Id));
        var companyOperator = byRole.Items[0];
        Assert.Equal(company.Username, companyOperator.Username);
        Assert.Equal(OfficerRoles, companyOperator.Roles);
        Assert.Equal(CompanyA, companyOperator.PrimaryCustodianId);
        Assert.True(companyOperator.IsOnboarded);

        var firstPage = await GetEnvelopeAsync<PagedList<UserSummary>>(appClient, $"/api/v1/admin/users?search={tag}&pageSize=2");
        Assert.Equal((3L, 2), (firstPage.TotalCount, firstPage.Items.Count));
        var secondPage = await GetEnvelopeAsync<PagedList<UserSummary>>(appClient, $"/api/v1/admin/users?search={tag}&pageSize=2&page=2");
        Assert.Single(secondPage.Items);
        var listedAdmin = Assert.Single(firstPage.Items.Concat(secondPage.Items), u => u.Id == admin.Id);
        Assert.Contains(QlacRoles.Admin, listedAdmin.Roles);

        var detail = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{department.Id}");
        Assert.Equal([TestRoles.CustodyOperator], detail.Roles);
        Assert.Equal(DepartmentA, detail.PrimaryCustodianId);
        Assert.Equal([DepartmentA], detail.AllowedCustodianIds);
        Assert.True(detail.IsOnboarded);

        Assert.Equal(HttpStatusCode.NotFound,
            (await appClient.GetAsync($"/api/v1/admin/users/{Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await appClient.GetAsync("/api/v1/admin/users?role=superuser")).StatusCode);
    }

    [Fact]
    public async Task Admin_assigns_business_roles_to_a_new_user_but_never_admin()
    {
        var userId = (await CreateRealmUserAsync(null, [])).Id;

        using var officerClient = await CreateBearerClientAsync(await CreateRealmUserAsync(Headquarters, OfficerRoles));
        Assert.Equal(HttpStatusCode.Forbidden,
            (await officerClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
                new { roles = new[] { TestRoles.CatalogEditor } })).StatusCode);

        using var appClient = await CreateBearerClientAsync(await CreateAdminAsync());

        var fresh = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Empty(fresh.Roles);
        Assert.False(fresh.IsOnboarded);

        var granted = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
            new { roles = OfficerRoles });
        Assert.Equal(HttpStatusCode.NoContent, granted.StatusCode);
        var afterGrant = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal(OfficerRoles, afterGrant.Roles);

        var narrowed = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
            new { roles = new[] { TestRoles.CustodyOperator } });
        Assert.Equal(HttpStatusCode.NoContent, narrowed.StatusCode);
        var afterNarrow = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal([TestRoles.CustodyOperator], afterNarrow.Roles);

        var adminAttempt = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
            new { roles = new[] { TestRoles.CustodyOperator, QlacRoles.Admin } });
        Assert.Equal(HttpStatusCode.BadRequest, adminAttempt.StatusCode);
        Assert.Contains("AdminRoleNotAssignable", await adminAttempt.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest,
            (await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles",
                new { roles = new[] { "superuser" } })).StatusCode);
        var unchanged = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal([TestRoles.CustodyOperator], unchanged.Roles);

        await GrantRealmRolesAsync(userId, QlacRoles.Admin);
        var cleared = await appClient.PutAsJsonAsync($"/api/v1/admin/users/{userId}/roles", new { roles = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.NoContent, cleared.StatusCode);
        var afterClear = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.Equal([QlacRoles.Admin], afterClear.Roles);

        Assert.Equal(HttpStatusCode.NotFound,
            (await appClient.PutAsJsonAsync($"/api/v1/admin/users/{Guid.NewGuid()}/roles",
                new { roles = new[] { TestRoles.CatalogEditor } })).StatusCode);
    }

    [Fact]
    public async Task Admin_creates_edits_assigns_and_deletes_a_role_that_applies_from_the_next_request()
    {
        var role = UniqueName("clerk_");
        var user = await CreateRealmUserAsync(Headquarters, OfficerRoles);
        var administrator = await CreateAdminAsync();
        using var admin = await CreateBearerClientAsync(administrator);
        var userRolesUrl = $"/api/v1/admin/users/{user.Id}/roles";

        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/admin/roles",
            new { name = "offline_access", label = "Offline", permissions = Array.Empty<PermissionGrant>() })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync("/api/v1/admin/roles",
            new { name = role, label = "Thủ kho", permissions = new[] { new PermissionGrant(Permissions.StockReceive, Reach.Own) } })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync(userRolesUrl, new { roles = new[] { role } })).StatusCode);

        using var clerk = await CreateBearerClientAsync(user);
        Assert.Equal([Permissions.StockReceive], (await GetMeAsync(clerk)).Permissions.Keys);

        var createdVersion = await GetRoleVersionAsync(admin, role);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync($"/api/v1/admin/roles/{role}",
            new { label = "Thủ kho", permissions = new[] { new PermissionGrant(Permissions.StockRecall, Reach.Below) }, version = createdVersion })).StatusCode);
        Assert.Equal(All, Assert.Single((await GetMeAsync(clerk)).Permissions).Value);

        var updatedVersion = await GetRoleVersionAsync(admin, role);
        var inUse = await admin.DeleteAsync($"/api/v1/admin/roles/{role}?expectedVersion={updatedVersion}");
        Assert.Equal(HttpStatusCode.Conflict, inUse.StatusCode);
        Assert.Contains(IdentityConflictException.RoleInUse, await inUse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync(userRolesUrl,
            new { roles = OfficerRoles })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/v1/admin/roles/{role}?expectedVersion={updatedVersion}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(userRolesUrl, new { roles = new[] { role } })).StatusCode);

        var changes = await GetEnvelopeAsync<PagedList<AccessChange>>(admin, "/api/v1/admin/access-changes");
        Assert.Equal(
            [
                (AccessChangeKind.RoleDeleted, role),
                (AccessChangeKind.UserRolesSet, user.Username),
                (AccessChangeKind.RoleUpdated, role),
                (AccessChangeKind.UserRolesSet, user.Username),
                (AccessChangeKind.RoleCreated, role),
            ],
            changes.Items.Select(c => (c.Kind, c.Subject)));
        Assert.All(changes.Items, c => Assert.Equal(administrator.Username, c.ChangedBy));
        Assert.Equal(OfficerRoles, changes.Items[3].EntriesBefore);
        Assert.Equal([role], changes.Items[3].EntriesAfter);
    }

    [Fact]
    public async Task Admin_assigns_moves_and_clears_the_unit_of_a_user_and_keeps_the_rest_of_the_account()
    {
        var (userId, username) = await CreateRealmUserAsync(null, [TestRoles.CustodyOperator]);
        var url = $"/api/v1/admin/users/{userId}/custodian";

        using var officerClient = await CreateBearerClientAsync(await CreateRealmUserAsync(Headquarters, OfficerRoles));
        Assert.Equal(HttpStatusCode.Forbidden,
            (await officerClient.PutAsJsonAsync(url, new { custodianId = CompanyA })).StatusCode);

        using var appClient = await CreateBearerClientAsync(await CreateAdminAsync());
        Assert.False((await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}")).IsOnboarded);

        foreach (var custodianId in new[] { CompanyA, DepartmentA })
        {
            Assert.Equal(HttpStatusCode.NoContent,
                (await appClient.PutAsJsonAsync(url, new { custodianId })).StatusCode);
            var assigned = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
            Assert.True(assigned.IsOnboarded);
            Assert.Equal(custodianId, assigned.PrimaryCustodianId);
            Assert.Equal([custodianId], assigned.AllowedCustodianIds);
            Assert.Equal((username, "Role", "Test", $"{username}@qlac.local", true),
                (assigned.Username, assigned.FirstName, assigned.LastName, assigned.Email, assigned.Enabled));
            Assert.Equal([TestRoles.CustodyOperator], assigned.Roles);
        }

        Assert.Equal(HttpStatusCode.BadRequest,
            (await appClient.PutAsJsonAsync(url, new { custodianId = TestIds.Missing })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await appClient.PutAsJsonAsync($"/api/v1/admin/users/{Guid.NewGuid()}/custodian", new { custodianId = CompanyA })).StatusCode);
        Assert.Equal(DepartmentA, (await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}")).PrimaryCustodianId);

        Assert.Equal(HttpStatusCode.NoContent,
            (await appClient.PutAsJsonAsync(url, new { custodianId = (long?)null })).StatusCode);
        var cleared = await GetEnvelopeAsync<UserDetail>(appClient, $"/api/v1/admin/users/{userId}");
        Assert.False(cleared.IsOnboarded);
        Assert.Empty(cleared.AllowedCustodianIds);
    }

    [Fact]
    public async Task Direct_post_login_and_register_endpoints_are_not_exposed_on_bff()
    {
        using var appClient = _factory.CreateClient();

        var postLogin = await appClient.PostAsJsonAsync("/api/v1/auth/login", new { username = "any.user", password = UserPassword });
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

    private async Task<SignedInBrowser> SignInWithNewBrowserAsync(string username)
    {
        var cookies = new TestCookieHandler();
        var appClient = CreateAppClient(cookies);
        using var kcClient = CreateKeycloakClient();
        await LoginViaKeycloakAsync(appClient, kcClient, username, UserPassword);
        return new SignedInBrowser(appClient, Assert.Single(cookies.CookiesNamed(".QLAC.Session")).Value);
    }

    private static async Task<string?[]> GetUsernamesAsync(IEnumerable<SignedInBrowser> browsers) =>
        await Task.WhenAll(browsers.Select(async browser => (await GetMeAsync(browser.Client)).Username));

    private static async Task<HttpStatusCode> LogoutAsync(SignedInBrowser browser)
    {
        var me = await GetMeAsync(browser.Client);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout?returnUrl=/");
        request.Headers.Add("X-CSRF-TOKEN", me.CsrfToken!);
        return (await browser.Client.SendAsync(request)).StatusCode;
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
                ["password"] = UserPassword,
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

    private static string UniqueName(string prefix) => $"{prefix}{Guid.NewGuid():N}"[..20];

    private Task<RealmUser> CreateAdminAsync() => CreateRealmUserAsync(null, [QlacRoles.Admin]);

    private async Task<RealmUser> CreateRealmUserAsync(long? unitId, string[] roles, string? username = null)
    {
        _ = _factory.Services;
        username ??= UniqueName("user.");
        using var adminHttp = await CreateMasterAdminClientAsync();
        var res = await adminHttp.PostAsJsonAsync($"{_keycloakBaseUrl}/admin/realms/qlac/users", new
        {
            username,
            email = $"{username}@qlac.local",
            firstName = "Role",
            lastName = "Test",
            enabled = true,
            emailVerified = true,
            credentials = new[] { new { type = "password", value = UserPassword, temporary = false } },
            attributes = unitId is { } id
                ? new Dictionary<string, string[]> { ["custodian_id"] = [$"{id}"], ["allowed_custodian_ids"] = [$"{id}"] }
                : [],
        });
        res.EnsureSuccessStatusCode();
        var user = new RealmUser(res.Headers.Location!.Segments[^1], username);
        await GrantRealmRolesAsync(user.Id, roles);
        return user;
    }

    private async Task GrantRealmRolesAsync(string userId, params string[] roleNames)
    {
        using var adminHttp = await CreateMasterAdminClientAsync();
        var roles = new List<JsonElement>();
        foreach (var roleName in roleNames)
        {
            roles.Add(await adminHttp.GetFromJsonAsync<JsonElement>($"{_keycloakBaseUrl}/admin/realms/qlac/roles/{roleName}"));
        }

        var res = await adminHttp.PostAsJsonAsync(
            $"{_keycloakBaseUrl}/admin/realms/qlac/users/{userId}/role-mappings/realm", roles);
        res.EnsureSuccessStatusCode();
    }

    private async Task<HttpClient> CreateBearerClientAsync(RealmUser user)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await GetCliAccessTokenAsync(user.Username));
        return client;
    }

    private static async Task<int> GetRoleVersionAsync(HttpClient admin, string role) =>
        (await GetEnvelopeAsync<RoleView[]>(admin, "/api/v1/admin/roles")).Single(r => r.Name == role).Version;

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

    private sealed record RealmUser(string Id, string Username);

    private sealed record SignedInBrowser(HttpClient Client, string SessionCookie);

    private sealed class TestCookieHandler : DelegatingHandler
    {
        private readonly Dictionary<string, string> _cookies = new(StringComparer.Ordinal);

        public IReadOnlyList<KeyValuePair<string, string>> CookiesNamed(string prefix) =>
            [.. _cookies.Where(cookie => cookie.Key.StartsWith(prefix, StringComparison.Ordinal))];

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
