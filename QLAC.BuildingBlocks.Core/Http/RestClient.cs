
using Microsoft.AspNetCore.WebUtilities;

namespace QLAC.BuildingBlocks.Http;

public class RestClient : IRestClient
{
    private readonly HttpClient _httpClient;
    public RestClient(HttpClient httpClient)
    {
        _httpClient = httpClient;
    }
    
    private async Task<TResponse?> SendAsync<TResponse>(HttpMethod method, 
        string url, 
        HttpContent? content,
        CancellationToken ct)
    {
        using var request = new HttpRequestMessage(method, url) { Content = content };
        using var response = await _httpClient.SendAsync(request, ct);

        if (!response.IsSuccessStatusCode)
            throw new RestClientException(method, url, response.StatusCode, await response.Content.ReadAsStringAsync(ct));

        if (response.StatusCode == System.Net.HttpStatusCode.NoContent || 
            response.Content.Headers.ContentLength == 0)
            return default;

        return await response.Content.ReadFromJsonAsync<TResponse>(ct);
    }
    public async Task<TResponse?> GetAsync<TResponse>(string url, 
        IReadOnlyDictionary<string, string?>? query = null,
        CancellationToken ct = default)
    {
        if (query is not null)
            url = QueryHelpers.AddQueryString(url, query);

        return await SendAsync<TResponse>(HttpMethod.Get, url, null, ct);        
    }

    public async Task<TResponse?> PostAsync<TRequest, TResponse>(string url, 
        TRequest body, 
        CancellationToken ct = default)
    {
        return await SendAsync<TResponse>(HttpMethod.Post, url, JsonContent.Create(body), ct);
    }
    public async Task<TResponse?> PutAsync<TRequest, TResponse>(string url, 
        TRequest body, 
        CancellationToken ct = default)
    {
        return await SendAsync<TResponse>(HttpMethod.Put, url, JsonContent.Create(body), ct);        
    }

    public async Task PutAsync(string url, CancellationToken ct = default)
    {
        await SendAsync<object>(HttpMethod.Put, url, null, ct);
    }

    public async Task<TResponse?> PatchAsync<TRequest, TResponse>(string url, 
        TRequest body, 
        CancellationToken ct = default)
    {
        return await SendAsync<TResponse>(HttpMethod.Patch, url, JsonContent.Create(body), ct);
    }

    public async Task DeleteAsync(string url, CancellationToken ct = default)
    {
        await SendAsync<object>(HttpMethod.Delete, url, null, ct);
    }

    public async Task DeleteAsync<TRequest>(string url, TRequest body, CancellationToken ct = default)
    {
        await SendAsync<object>(HttpMethod.Delete, url, JsonContent.Create(body), ct);
    }

    public async Task<TResponse?> PostFormAsync<TResponse>(string url, 
        IEnumerable<KeyValuePair<string, string>> form,
        CancellationToken ct = default)
    {
        return await SendAsync<TResponse>(HttpMethod.Post, url, new FormUrlEncodedContent(form), ct);
    }

}
