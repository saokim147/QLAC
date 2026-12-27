namespace QLAC.Server.Modules.Identity;

public sealed class IdentityConflictException(string message) : Exception(message)
{
    public const string RoleChanged = "This role was changed by someone else. Reload and try again.";
    public const string RoleNameTaken = "This role code is already in use.";
    public const string RoleInUse = "This role still has users. Remove it from them first.";
}
