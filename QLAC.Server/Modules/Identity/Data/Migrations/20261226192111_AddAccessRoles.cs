using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Identity.Data.Migrations
{
    public partial class AddAccessRoles : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "access_change",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    kind = table.Column<string>(type: "text", nullable: false),
                    subject = table.Column<string>(type: "text", nullable: false),
                    changed_by = table.Column<string>(type: "text", nullable: false),
                    changed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    label_before = table.Column<string>(type: "text", nullable: true),
                    label_after = table.Column<string>(type: "text", nullable: true),
                    entries_before = table.Column<string[]>(type: "text[]", nullable: false),
                    entries_after = table.Column<string[]>(type: "text[]", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_access_change", x => x.id);
                    table.CheckConstraint("ck_access_change_kind", "kind IN ('ROLE_CREATED','ROLE_UPDATED','ROLE_DELETED','USER_ROLES_SET')");
                });

            migrationBuilder.CreateTable(
                name: "access_role",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    label = table.Column<string>(type: "text", nullable: false),
                    version = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_access_role", x => x.id);
                    table.CheckConstraint("ck_access_role_not_admin", "name <> 'admin'");
                });

            migrationBuilder.CreateTable(
                name: "access_role_permission",
                columns: table => new
                {
                    role_id = table.Column<long>(type: "bigint", nullable: false),
                    permission = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_access_role_permission", x => new { x.role_id, x.permission });
                    table.ForeignKey(
                        name: "FK_access_role_permission_access_role_role_id",
                        column: x => x.role_id,
                        principalTable: "access_role",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_access_role_name",
                table: "access_role",
                column: "name",
                unique: true);

            migrationBuilder.Sql("""
                INSERT INTO access_role (name, label, version) VALUES
                    ('catalog_editor', 'Biên tập danh mục', 1),
                    ('custody_operator', 'Nghiệp vụ ấn chỉ', 1);

                INSERT INTO access_role_permission (role_id, permission)
                SELECT r.id, p.permission
                FROM access_role r
                JOIN (VALUES
                    ('catalog_editor', 'catalog.write'),
                    ('custody_operator', 'stock.receive'),
                    ('custody_operator', 'stock.request'),
                    ('custody_operator', 'stock.allocate'),
                    ('custody_operator', 'stock.confirm'),
                    ('custody_operator', 'stock.recall'),
                    ('custody_operator', 'sales.declare'),
                    ('custody_operator', 'agents.manage'),
                    ('custody_operator', 'agent_stock.transfer')
                ) AS p (role_name, permission) ON p.role_name = r.name;
                """);
        }
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "access_change");

            migrationBuilder.DropTable(
                name: "access_role_permission");

            migrationBuilder.DropTable(
                name: "access_role");
        }
    }
}
