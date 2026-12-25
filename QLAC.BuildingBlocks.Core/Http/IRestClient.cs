namespace QLAC.BuildingBlocks.Http;

public interface IRestClient
{
    Task<TResponse?> GetAsync<TResponse>(string url, 
        IReadOnlyDictionary<string, string?>? query = null,
        CancellationToken ct = default);

    Task<TResponse?> PostAsync<TRequest, TResponse>(string url, 
        TRequest body, 
        CancellationToken ct = default);

    Task<TResponse?> PutAsync<TRequest, TResponse>(string url, 
        TRequest body, 
        CancellationToken ct = default);

    Task PutAsync(string url,
        CancellationToken ct = default);

    Task<TResponse?> PatchAsync<TRequest, TResponse>(string url, 
        TRequest body, 
        CancellationToken ct = default);

    Task DeleteAsync(string url, 
        CancellationToken ct = default);

    Task DeleteAsync<TRequest>(string url,
        TRequest body,
        CancellationToken ct = default);

    Task<TResponse?> PostFormAsync<TResponse>(string url, 
        IEnumerable<KeyValuePair<string, string>> form,
        CancellationToken ct = default);

}