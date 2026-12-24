using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetTemporaryDeclaration(long Id);

public static class GetTemporaryDeclarationHandler
{
    public static Task<TemporaryDeclaration?> Handle(
        GetTemporaryDeclaration query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct) =>
        actorAccessor.Current.IsOnboarded
            ? db.TemporaryDeclarations.AsNoTracking()
                .Include(d => d.Lines)
                .SingleOrDefaultAsync(d => d.Id == query.Id, ct)
            : throw new ForbiddenAccessException("Unit assignment is required to view temporary declarations.");
}
