using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Modules.Identity.Data;

public sealed class IdentityDbContext(DbContextOptions<IdentityDbContext> options) : DbContext(options)
{
    public DbSet<AccessRole> Roles => Set<AccessRole>();
    public DbSet<AccessChange> Changes => Set<AccessChange>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var role = model.Entity<AccessRole>();
        role.ToTable("access_role", t => t.HasCheckConstraint("ck_access_role_not_admin", "name <> 'admin'"));
        role.HasIndex(r => r.Name).IsUnique();
        role.Property(r => r.Version).IsConcurrencyToken();
        role.HasMany(r => r.Permissions).WithOne().HasForeignKey(p => p.RoleId).OnDelete(DeleteBehavior.Cascade);

        var permission = model.Entity<AccessRolePermission>();
        permission.ToTable("access_role_permission", t => t.HasCheckConstraint(
            "ck_access_role_permission_reach", "reach IN ('OWN','BELOW','ALL') AND (permission <> 'stock.view' OR reach <> 'OWN') AND (permission <> 'loss.report' OR reach = 'OWN')"));
        permission.Property(p => p.Reach)
            .HasConversion(reach => reach.ToString().ToUpperInvariant(), stored => Enum.Parse<Reach>(stored, true));
        permission.HasKey(p => new { p.RoleId, p.Permission });

        var change = model.Entity<AccessChange>();
        change.ToTable("access_change", t => t.HasCheckConstraint(
            "ck_access_change_kind", "kind IN ('ROLE_CREATED','ROLE_UPDATED','ROLE_DELETED','USER_ROLES_SET')"));

        foreach (var entity in model.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                property.SetColumnName(JsonNamingPolicy.SnakeCaseLower.ConvertName(property.Name));
            }
        }
    }
}

internal sealed class IdentityDbContextFactory : IDesignTimeDbContextFactory<IdentityDbContext>
{
    public IdentityDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<IdentityDbContext>()
            .UseNpgsql("Host=localhost;Database=catalog;Username=postgres;Password=postgres")
            .Options;
        return new IdentityDbContext(options);
    }
}
