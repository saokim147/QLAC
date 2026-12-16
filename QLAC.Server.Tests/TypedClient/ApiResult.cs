using System.Net;
using System.Net.Http.Headers;
using QLAC.Server.BuildingBlocks.Endpoint;

namespace QLAC.Server.Tests.TypedClient;

/// <summary>
/// Outcome of a typed API call: the raw HTTP response plus the deserialized <see cref="ApiResponse{T}"/>
/// envelope when the body is JSON. Status, errors, message and location serve the error-path assertions;
/// <see cref="Data"/> the success path.
/// </summary>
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

/// <summary>A downloaded file body with the headers the tests assert on.</summary>
internal sealed record FileResult(
    HttpStatusCode Status,
    string? ContentType,
    byte[] Bytes,
    EntityTagHeaderValue? ETag);
