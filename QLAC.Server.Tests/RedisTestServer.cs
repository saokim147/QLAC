using Testcontainers.Redis;

namespace QLAC.Server.Tests;

internal static class RedisTestServer
{
    private static readonly Lazy<Task<RedisContainer>> SharedContainer = new(StartContainerAsync);

    public static async Task<string> GetConnectionStringAsync() =>
        (await SharedContainer.Value).GetConnectionString();

    private static async Task<RedisContainer> StartContainerAsync()
    {
        var container = new RedisBuilder("redis:8.10").Build();
        await container.StartAsync();
        return container;
    }
}
