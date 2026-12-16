using QLAC.Server.BuildingBlocks.Storage;

namespace QLAC.Server.Tests;

internal sealed class SwitchableObjectStorage(
    Func<IObjectStorage?> currentAccessor,
    S3ObjectStorage? fallback = null) : IObjectStorage, IDisposable
{
    public Task EnsureBucketAsync(CancellationToken ct = default) =>
        Resolve().EnsureBucketAsync(ct);

    public Task PutAsync(string key, Stream content, string contentType, CancellationToken ct = default) =>
        Resolve().PutAsync(key, content, contentType, ct);

    public Task<StoredObject?> GetAsync(string key, CancellationToken ct = default) =>
        Resolve().GetAsync(key, ct);

    public Task<bool> ExistsAsync(string key, CancellationToken ct = default) =>
        Resolve().ExistsAsync(key, ct);

    public Task DeleteAsync(string key, CancellationToken ct = default) =>
        Resolve().DeleteAsync(key, ct);

    public void Dispose() => fallback?.Dispose();

    private IObjectStorage Resolve() =>
        currentAccessor()
        ?? fallback
        ?? throw new InvalidOperationException("Object storage is not configured for the current test.");
}
