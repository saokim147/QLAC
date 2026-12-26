using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QLAC.Server.Modules.Identity.Data.Migrations
{
    public partial class AddPermissionReach : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "reach",
                table: "access_role_permission",
                type: "text",
                nullable: false,
                defaultValue: "OWN");

            migrationBuilder.Sql("UPDATE access_role_permission SET reach = 'BELOW' WHERE permission = 'agents.manage';");

            migrationBuilder.AddCheckConstraint(
                name: "ck_access_role_permission_reach",
                table: "access_role_permission",
                sql: "reach IN ('OWN','BELOW','ALL') AND (permission <> 'stock.view' OR reach <> 'OWN')");
        }
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM access_role_permission WHERE permission = 'stock.view';");

            migrationBuilder.DropCheckConstraint(
                name: "ck_access_role_permission_reach",
                table: "access_role_permission");

            migrationBuilder.DropColumn(
                name: "reach",
                table: "access_role_permission");
        }
    }
}
