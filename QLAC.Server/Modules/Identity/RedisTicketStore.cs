using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using StackExchange.Redis;

namespace QLAC.Server.Modules.Identity;

public sealed class RedisTicketStore(
    IConfiguration configuration,
    IDataProtectionProvider dataProtection,
    TimeProvider timeProvider) : ITicketStore, IAsyncDisposable
{
    public const string ConnectionName = "Redis";
    public const string KeyPrefix = "qlac:session:";

    private readonly IDataProtector _protector = dataProtection.CreateProtector("QLAC.Session.Ticket");
    private readonly Lazy<Task<ConnectionMultiplexer>> _connection = new(() => ConnectAsync(configuration));

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        var sessionId = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        await WriteAsync(sessionId, ticket, When.Always);
        return sessionId;
    }

    public Task RenewAsync(string key, AuthenticationTicket ticket) => WriteAsync(key, ticket, When.Exists);

    public async Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        var database = await GetDatabaseAsync();
        byte[]? payload = await database.StringGetAsync(KeyPrefix + key);
        if (payload is null)
        {
            return null;
        }

        try
        {
            return TicketSerializer.Default.Deserialize(_protector.Unprotect(payload));
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    public async Task RemoveAsync(string key)
    {
        var database = await GetDatabaseAsync();
        await database.KeyDeleteAsync(KeyPrefix + key);
    }

    public async ValueTask DisposeAsync()
    {
        if (_connection.IsValueCreated)
        {
            await (await _connection.Value).DisposeAsync();
        }
    }

    private async Task WriteAsync(string sessionId, AuthenticationTicket ticket, When when)
    {
        var expiresAt = ticket.Properties.ExpiresUtc
            ?? throw new InvalidOperationException("A session ticket must have an expiry.");
        var lifetime = expiresAt - timeProvider.GetUtcNow();
        if (lifetime <= TimeSpan.Zero)
        {
            await RemoveAsync(sessionId);
            return;
        }

        var database = await GetDatabaseAsync();
        var payload = _protector.Protect(TicketSerializer.Default.Serialize(ticket));
        await database.StringSetAsync(KeyPrefix + sessionId, payload, lifetime, when);
    }

    private async Task<IDatabase> GetDatabaseAsync() => (await _connection.Value).GetDatabase();

    private static async Task<ConnectionMultiplexer> ConnectAsync(IConfiguration configuration)
    {
        var options = ConfigurationOptions.Parse(
            configuration.GetConnectionString(ConnectionName)
            ?? throw new InvalidOperationException($"ConnectionStrings:{ConnectionName} is required."));
        options.AbortOnConnectFail = false;
        return await ConnectionMultiplexer.ConnectAsync(options);
    }
}
