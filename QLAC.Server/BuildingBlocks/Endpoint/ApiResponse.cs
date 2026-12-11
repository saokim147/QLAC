using Microsoft.AspNetCore.Http.HttpResults;

namespace QLAC.Server.BuildingBlocks.Endpoint;

public sealed record ApiResponse<T>(int StatusCode, 
    string Message, 
    T? Data, 
    IReadOnlyList<ApiError>? Errors)
{
    public bool Success => StatusCode is >= 200 and < 300;
}

public sealed record ApiError(string Field, string Code, string Message);

public static class ApiResponses
{
    public static Created<ApiResponse<T>> Created<T>(string location, T data, string message) =>
        TypedResults.Created(location, new ApiResponse<T>(StatusCodes.Status201Created, message, data, null));

    public static Ok<ApiResponse<T>> Ok<T>(T value) =>
        TypedResults.Ok(new ApiResponse<T>(StatusCodes.Status200OK, "OK", value, null));

    public static IResult Found<T>(T? value, string resource) where T : class =>
        value is not null ? Ok(value) : NotFound(resource);

    public static IResult Changed(bool found, string resource) =>
        found ? TypedResults.NoContent() : NotFound(resource);

    public static JsonHttpResult<ApiResponse<object>> NotFound(string resource) =>
        Error(StatusCodes.Status404NotFound, $"{resource} not found.");

    public static JsonHttpResult<ApiResponse<object>> Error(int status, 
        string message, 
        IReadOnlyList<ApiError>? errors = null) =>
        TypedResults.Json(new ApiResponse<object>(status, message, null, errors), 
            statusCode: status);
}
