namespace QLAC.Server.Modules.Custody;

internal sealed class CustodyConflictException(string message) : Exception(message)
{
    public const string SerialsAlreadyReceived =
        "The serial range overlaps an existing stock receipt for this template.";
}
