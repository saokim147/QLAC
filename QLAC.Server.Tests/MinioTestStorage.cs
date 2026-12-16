using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using QLAC.Server.BuildingBlocks.Storage;

namespace QLAC.Server.Tests;

internal sealed class MinioTestStorage : IAsyncDisposable
{
    private const string MinioImage =
        "cgr.dev/chainguard/minio@sha256:28f164c066f5ed71e8735361910308da83c38782dd239e9a1218f515063a4f9c";
    private const ushort ApiPort = 9000;
    private const string AccessKey = "minioadmin";
    private const string SecretKey = "minioadmin123";

    private static readonly Lazy<Task<IContainer>> SharedContainer = new(StartContainerAsync);

    private readonly S3ObjectStorage _storage;

    private MinioTestStorage(StorageOptions options)
    {
        Options = options;
        _storage = new S3ObjectStorage(Microsoft.Extensions.Options.Options.Create(options));
    }

    public StorageOptions Options { get; }

    public IObjectStorage Storage => _storage;

    public static async Task<MinioTestStorage> CreateAsync()
    {
        var container = await SharedContainer.Value;
        var mappedPort = container.GetMappedPublicPort(ApiPort);
        var options = new StorageOptions
        {
            ServiceUrl = $"http://{container.Hostname}:{mappedPort}",
            AccessKey = AccessKey,
            SecretKey = SecretKey,
            BucketName = $"qlac-test-{Guid.NewGuid():N}",
            ForcePathStyle = true
        };

        return new MinioTestStorage(options);
    }

    public ValueTask DisposeAsync()
    {
        _storage.Dispose();
        return ValueTask.CompletedTask;
    }

    private static async Task<IContainer> StartContainerAsync()
    {
        var container = new ContainerBuilder(MinioImage)
            .WithCommand("server", "/tmp/minio-data")
            .WithEnvironment("MINIO_ROOT_USER", AccessKey)
            .WithEnvironment("MINIO_ROOT_PASSWORD", SecretKey)
            .WithPortBinding(ApiPort, true)
            .WithWaitStrategy(Wait.ForUnixContainer()
                .UntilHttpRequestIsSucceeded(r => r.ForPort(ApiPort).ForPath("/minio/health/live")))
            .Build();

        await container.StartAsync();
        return container;
    }
}
