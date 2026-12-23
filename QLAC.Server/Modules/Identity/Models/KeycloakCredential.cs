namespace QLAC.Server.Modules.Identity.Models;

public sealed record KeycloakCredential(string Type, string Value, bool Temporary);
