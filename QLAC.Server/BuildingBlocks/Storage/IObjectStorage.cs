namespace QLAC.Server.BuildingBlocks.Storage;

public sealed class StoredObject(
    Stream content,
    string contentType,
    long contentLength,
    string? eTag,
    IDisposable? owner = null) : IDisposable, IAsyncDisposable
{
    public Stream Content { get; } = content;
    public string ContentType { get; } = contentType;
    public long ContentLength { get; } = contentLength;
    public string? ETag { get; } = eTag;

    public void Dispose()
    {
        Content.Dispose();
        owner?.Dispose();
    }

    public async ValueTask DisposeAsync()
    {
        await Content.DisposeAsync();
        owner?.Dispose();
    }
}

public interface IObjectStorage
{
    Task EnsureBucketAsync(CancellationToken ct = default);
    Task PutAsync(string key, Stream content, string contentType, CancellationToken ct = default);
    Task<StoredObject?> GetAsync(string key, CancellationToken ct = default);
    Task<bool> ExistsAsync(string key, CancellationToken ct = default);
    Task DeleteAsync(string key, CancellationToken ct = default);
}
