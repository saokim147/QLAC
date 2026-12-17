namespace QLAC.Server.BuildingBlocks.Auth;

/// <summary>
/// Thrown when an authenticated actor lacks the role or custodian scope required for an operation.
/// </summary>
public sealed class ForbiddenAccessException(string message) : Exception(message);
