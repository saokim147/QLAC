using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity;
using StackExchange.Redis;
using Xunit;

namespace QLAC.Server.Tests.Auth;

public sealed class RedisTicketStoreTests : IAsyncLifetime
{
    private readonly IDataProtectionProvider _dataProtection = new EphemeralDataProtectionProvider();
    private ConnectionMultiplexer _redis = null!;
    private IConfiguration _configuration = null!;
    private RedisTicketStore _store = null!;

    public async Task InitializeAsync()
    {
        var connectionString = await RedisTestServer.GetConnectionStringAsync();
        _redis = await ConnectionMultiplexer.ConnectAsync(connectionString);
        _configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:Redis"] = connectionString })
            .Build();
        _store = CreateStore(_dataProtection);
    }

    public async Task DisposeAsync()
    {
        await _store.DisposeAsync();
        await _redis.DisposeAsync();
    }

    [Fact]
    public async Task Stored_session_is_read_back_and_is_encrypted_and_expires_with_the_ticket()
    {
        var refreshToken = Guid.NewGuid().ToString();
        var sessionId = await _store.StoreAsync(CreateTicket(refreshToken, TimeSpan.FromMinutes(30)));

        var saved = await _store.RetrieveAsync(sessionId);
        Assert.Equal(refreshToken, saved?.Properties.GetTokenValue(AuthTokenProperties.RefreshToken));
        Assert.Equal("officer", saved?.Principal.FindFirstValue(QlacClaimTypes.Username));

        var key = RedisTicketStore.KeyPrefix + sessionId;
        byte[] raw = (await _redis.GetDatabase().StringGetAsync(key))!;
        Assert.DoesNotContain(refreshToken, Encoding.UTF8.GetString(raw));
        var lifetime = await _redis.GetDatabase().KeyTimeToLiveAsync(key);
        Assert.InRange(lifetime!.Value, TimeSpan.FromMinutes(29), TimeSpan.FromMinutes(30));
    }

    [Fact]
    public async Task Renewing_replaces_the_tokens_but_never_revives_a_removed_session()
    {
        var sessionId = await _store.StoreAsync(CreateTicket("old", TimeSpan.FromMinutes(30)));

        await _store.RenewAsync(sessionId, CreateTicket("new", TimeSpan.FromMinutes(30)));
        var renewed = await _store.RetrieveAsync(sessionId);
        Assert.Equal("new", renewed?.Properties.GetTokenValue(AuthTokenProperties.RefreshToken));

        await _store.RemoveAsync(sessionId);
        await _store.RenewAsync(sessionId, CreateTicket("late", TimeSpan.FromMinutes(30)));
        Assert.Null(await _store.RetrieveAsync(sessionId));
    }

    [Fact]
    public async Task Session_encrypted_with_another_key_is_treated_as_missing()
    {
        var sessionId = await _store.StoreAsync(CreateTicket("token", TimeSpan.FromMinutes(30)));

        await using var otherStore = CreateStore(new EphemeralDataProtectionProvider());
        Assert.Null(await otherStore.RetrieveAsync(sessionId));
    }

    [Fact]
    public async Task Sessions_created_at_the_same_time_get_their_own_id_and_tokens()
    {
        var tokens = Enumerable.Range(0, 1000).Select(number => $"token-{number}").ToArray();

        var sessionIds = await Task.WhenAll(tokens.Select(token =>
            Task.Run(() => _store.StoreAsync(CreateTicket(token, TimeSpan.FromMinutes(30))))));
        var saved = await Task.WhenAll(sessionIds.Select(_store.RetrieveAsync));

        Assert.Equal(tokens.Length, sessionIds.Distinct().Count());
        Assert.Equal(tokens, saved.Select(ticket => ticket?.Properties.GetTokenValue(AuthTokenProperties.RefreshToken)));
    }

    [Fact]
    public async Task Signing_out_while_the_session_is_being_renewed_always_ends_it()
    {
        var sessionIds = await Task.WhenAll(Enumerable.Range(0, 200).Select(_ =>
            _store.StoreAsync(CreateTicket("old", TimeSpan.FromMinutes(30)))));

        await Task.WhenAll(sessionIds.SelectMany(sessionId => new[]
        {
            Task.Run(() => _store.RenewAsync(sessionId, CreateTicket("new", TimeSpan.FromMinutes(30)))),
            Task.Run(() => _store.RemoveAsync(sessionId)),
            Task.Run(() => _store.RenewAsync(sessionId, CreateTicket("newer", TimeSpan.FromMinutes(30)))),
        }));

        Assert.All(await Task.WhenAll(sessionIds.Select(_store.RetrieveAsync)), Assert.Null);
    }

    private RedisTicketStore CreateStore(IDataProtectionProvider dataProtection) =>
        new(_configuration, dataProtection, TimeProvider.System);

    private static AuthenticationTicket CreateTicket(string refreshToken, TimeSpan lifetime)
    {
        var properties = new AuthenticationProperties { ExpiresUtc = DateTimeOffset.UtcNow.Add(lifetime) };
        properties.StoreTokens([new AuthenticationToken { Name = AuthTokenProperties.RefreshToken, Value = refreshToken }]);
        var identity = new ClaimsIdentity([new Claim(QlacClaimTypes.Username, "officer")], AuthSchemes.Cookie);
        return new AuthenticationTicket(new ClaimsPrincipal(identity), properties, AuthSchemes.Cookie);
    }
}
