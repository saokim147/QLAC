using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAllocationAdjustment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "allocation_adjustment",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    allocation_id = table.Column<long>(type: "bigint", nullable: false),
                    reason = table.Column<string>(type: "text", nullable: false),
                    adjusted_by = table.Column<string>(type: "text", nullable: false),
                    adjusted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    previous_to_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    previous_receiving_agent_code = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_allocation_adjustment", x => x.id);
                    table.ForeignKey(
                        name: "FK_allocation_adjustment_allocation_allocation_id",
                        column: x => x.allocation_id,
                        principalTable: "allocation",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "allocation_adjustment_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    allocation_adjustment_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    packaging_unit_id = table.Column<long>(type: "bigint", nullable: false),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_allocation_adjustment_line", x => x.id);
                    table.ForeignKey(
                        name: "FK_allocation_adjustment_line_allocation_adjustment_allocation~",
                        column: x => x.allocation_adjustment_id,
                        principalTable: "allocation_adjustment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_allocation_adjustment_allocation_id",
                table: "allocation_adjustment",
                column: "allocation_id");

            migrationBuilder.CreateIndex(
                name: "IX_allocation_adjustment_line_allocation_adjustment_id",
                table: "allocation_adjustment_line",
                column: "allocation_adjustment_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "allocation_adjustment_line");

            migrationBuilder.DropTable(
                name: "allocation_adjustment");
        }
    }
}
