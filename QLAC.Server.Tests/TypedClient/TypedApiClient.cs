using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using QLAC.Server.BuildingBlocks.Endpoint;

namespace QLAC.Server.Tests.TypedClient;

/// <summary>
/// Shared plumbing for the module typed clients: JSON envelope calls, status-only calls,
/// and query-string assembly.
/// </summary>
internal abstract class TypedApiClient
{
    /// <summary>
    /// The wire shape of <see cref="ApiResponse{T}"/> with <c>data</c> left raw, so error envelopes
    /// (<c>data: null</c>) still deserialize when <c>T</c> is a value type.
    /// </summary>
    private sealed record Envelope(int StatusCode, string Message, JsonElement? Data, IReadOnlyList<ApiError>? Errors);

    protected TypedApiClient(HttpClient http) => Http = http;

    protected HttpClient Http { get; }

    protected static async Task<ApiResult<T>> ReadEnvelopeAsync<T>(HttpResponseMessage response)
    {
        ApiResponse<T>? body = null;
        if (string.Equals(response.Content.Headers.ContentType?.MediaType, "application/json", StringComparison.OrdinalIgnoreCase))
        {
            var envelope = await response.Content.ReadFromJsonAsync<Envelope>();
            if (envelope is not null)
            {
                var data = envelope.Data is { ValueKind: not (JsonValueKind.Null or JsonValueKind.Undefined) } element
                    ? element.Deserialize<T>(JsonSerializerOptions.Web)
                    : default;
                body = new ApiResponse<T>(envelope.StatusCode, envelope.Message, data, envelope.Errors);
            }
        }

        return new ApiResult<T>(response, body);
    }

    protected async Task<ApiResult<T>> GetAsync<T>(string url) =>
        await ReadEnvelopeAsync<T>(await Http.GetAsync(url));

    protected async Task<ApiResult<T>> PostAsync<T>(string url, object payload) =>
        await ReadEnvelopeAsync<T>(await Http.PostAsJsonAsync(url, payload));

    protected async Task<HttpStatusCode> PostForStatusAsync(string url, object payload) =>
        (await Http.PostAsJsonAsync(url, payload)).StatusCode;

    protected async Task<HttpStatusCode> PutForStatusAsync(string url, object payload) =>
        (await Http.PutAsJsonAsync(url, payload)).StatusCode;

    protected async Task<HttpStatusCode> DeleteForStatusAsync(string url) =>
        (await Http.DeleteAsync(url)).StatusCode;

    /// <summary>
    /// Builds a query string from the non-empty values (for example <c>?page=2&amp;search=zz</c>);
    /// empty when every value is absent.
    /// </summary>
    protected static string QueryString(params (string Name, string? Value)[] pairs)
    {
        var present = pairs.Where(p => !string.IsNullOrEmpty(p.Value)).ToArray();
        return present.Length == 0
            ? string.Empty
            : "?" + string.Join("&", present.Select(p => $"{p.Name}={Uri.EscapeDataString(p.Value!)}"));
    }
}
