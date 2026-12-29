using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QLAC.Server.Modules.Identity.Data.Migrations
{
    public partial class AddLossPermissions : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_access_role_permission_reach",
                table: "access_role_permission");

            migrationBuilder.AddCheckConstraint(
                name: "ck_access_role_permission_reach",
                table: "access_role_permission",
                sql: "reach IN ('OWN','BELOW','ALL') AND (permission <> 'stock.view' OR reach <> 'OWN') AND (permission <> 'loss.report' OR reach = 'OWN')");

            migrationBuilder.Sql("""
                INSERT INTO access_role_permission (role_id, permission, reach)
                SELECT r.id, p.permission, 'OWN'
                FROM access_role r
                CROSS JOIN (VALUES ('loss.report'), ('loss.approve')) AS p (permission)
                WHERE r.name = 'custody_operator';
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM access_role_permission WHERE permission IN ('loss.report', 'loss.approve');");

            migrationBuilder.DropCheckConstraint(
                name: "ck_access_role_permission_reach",
                table: "access_role_permission");

            migrationBuilder.AddCheckConstraint(
                name: "ck_access_role_permission_reach",
                table: "access_role_permission",
                sql: "reach IN ('OWN','BELOW','ALL') AND (permission <> 'stock.view' OR reach <> 'OWN')");
        }
    }
}
