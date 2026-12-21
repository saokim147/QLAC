namespace QLAC.BuildingBlocks.Http;

public sealed class RestClientException : HttpRequestException
{
    public string? ResponseBody { get; }

    public RestClientException(HttpMethod method, string url, System.Net.HttpStatusCode status, string? body)
        : base($"{method} {url} failed with {(int)status} {status}", null, status)
    {
        ResponseBody = body;
    }
}
