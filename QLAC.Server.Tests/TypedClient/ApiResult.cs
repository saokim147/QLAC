using System.Net;
using System.Net.Http.Headers;
using QLAC.BuildingBlocks.Endpoint;

namespace QLAC.Server.Tests.TypedClient;

internal sealed record ApiResult<T>(HttpResponseMessage Response, ApiResponse<T>? Body)
{
    public HttpStatusCode Status => Response.StatusCode;

    public bool Success => Response.IsSuccessStatusCode;

    public string? Message => Body?.Message;

    public IReadOnlyList<ApiError>? Errors => Body?.Errors;

    public string? Location => Response.Headers.Location?.OriginalString;

    public T Data => Body is { Success: true } body
        ? body.Data!
        : throw new InvalidOperationException(
            $"The {(int)Status} {Status} response carries no data (message: {Message ?? "none"}).");
}

internal sealed record FileResult(
    HttpStatusCode Status,
    string? ContentType,
    byte[] Bytes,
    EntityTagHeaderValue? ETag);
