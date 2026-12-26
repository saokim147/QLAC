using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetTemporaryDeclaration(long Id);

public static class GetTemporaryDeclarationHandler
{
    public static async Task<TemporaryDeclaration?> Handle(
        GetTemporaryDeclaration query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view temporary declarations.");
        }

        var declaration = await db.TemporaryDeclarations.AsNoTracking()
            .Include(d => d.RetailAgent)
            .Include(d => d.Lines)
            .SingleOrDefaultAsync(d => d.Id == query.Id, ct);

        if (declaration is not null &&
            !actor.CanViewCustodian(declaration.HolderCustodianId) &&
            !actor.CanViewCustodian(declaration.DeclaringCustodianId))
        {
            throw new ForbiddenAccessException("You can only view declarations involving your assigned custodian.");
        }

        return declaration;
    }
}
