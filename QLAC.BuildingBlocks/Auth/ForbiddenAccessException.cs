namespace QLAC.BuildingBlocks.Auth;

public sealed class ForbiddenAccessException(string message) : Exception(message);
