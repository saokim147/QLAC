using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    public partial class AddRetailAgent : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "retail_agent",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    managing_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    recorded_by = table.Column<string>(type: "text", nullable: false),
                    recorded_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_retail_agent", x => x.id);
                    table.ForeignKey(
                        name: "FK_retail_agent_custodian_managing_custodian_id",
                        column: x => x.managing_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "agency_contract",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    retail_agent_id = table.Column<long>(type: "bigint", nullable: false),
                    contract_number = table.Column<string>(type: "text", nullable: false),
                    starts_on = table.Column<DateOnly>(type: "date", nullable: false),
                    ends_on = table.Column<DateOnly>(type: "date", nullable: true),
                    recorded_by = table.Column<string>(type: "text", nullable: false),
                    recorded_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    terminated_on = table.Column<DateOnly>(type: "date", nullable: true),
                    terminated_by = table.Column<string>(type: "text", nullable: true),
                    termination_reason = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_agency_contract", x => x.id);
                    table.CheckConstraint("ck_agency_contract_dates", "ends_on IS NULL OR ends_on >= starts_on");
                    table.CheckConstraint("ck_agency_contract_termination", "num_nonnulls(terminated_on, terminated_by, termination_reason) IN (0, 3)");
                    table.ForeignKey(
                        name: "FK_agency_contract_retail_agent_retail_agent_id",
                        column: x => x.retail_agent_id,
                        principalTable: "retail_agent",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_agency_contract_contract_number",
                table: "agency_contract",
                column: "contract_number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_agency_contract_retail_agent_id",
                table: "agency_contract",
                column: "retail_agent_id");

            migrationBuilder.CreateIndex(
                name: "IX_retail_agent_code",
                table: "retail_agent",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_retail_agent_managing_custodian_id",
                table: "retail_agent",
                column: "managing_custodian_id");
        }
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "agency_contract");

            migrationBuilder.DropTable(
                name: "retail_agent");
        }
    }
}
