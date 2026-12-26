using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Modules.Identity.Data;

public sealed class DatabaseRoleMatrixSource(IServiceScopeFactory scopes) : IRoleMatrixSource
{
    private readonly SemaphoreSlim _reloading = new(1, 1);
    private volatile UnitTree _units = UnitTree.Empty;
    private volatile RoleMatrix _current = RoleMatrix.Empty;

    public RoleMatrix Current => _current;

    public Task LoadAsync(UnitTree units)
    {
        _units = units;
        return ReloadAsync();
    }

    public async Task ReloadAsync()
    {
        await _reloading.WaitAsync();
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var roles = await scope.ServiceProvider.GetRequiredService<IdentityDbContext>().Roles.AsNoTracking()
                .Include(r => r.Permissions)
                .OrderBy(r => r.Id)
                .ToListAsync();
            _current = new RoleMatrix(roles.ToDictionary(r => r.Name, r => (IReadOnlyCollection<PermissionGrant>)r.Grants()), _units);
        }
        finally
        {
            _reloading.Release();
        }
    }
}
