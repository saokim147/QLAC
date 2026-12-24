using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAllocationRequest : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "allocation_request_id",
                table: "allocation",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "allocation_request",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    requesting_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    superior_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    receiving_agent_code = table.Column<string>(type: "text", nullable: true),
                    requested_on = table.Column<DateOnly>(type: "date", nullable: false),
                    note = table.Column<string>(type: "text", nullable: true),
                    status = table.Column<string>(type: "text", nullable: false),
                    requested_by = table.Column<string>(type: "text", nullable: false),
                    requested_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    closed_by = table.Column<string>(type: "text", nullable: true),
                    closed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    close_reason = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_allocation_request", x => x.id);
                    table.CheckConstraint("ck_allocation_request_status", "status IN ('REQUESTED','ALLOCATED','REJECTED','WITHDRAWN')");
                    table.ForeignKey(
                        name: "FK_allocation_request_custodian_requesting_custodian_id",
                        column: x => x.requesting_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_allocation_request_custodian_superior_custodian_id",
                        column: x => x.superior_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "allocation_request_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    allocation_request_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_allocation_request_line", x => x.id);
                    table.CheckConstraint("ck_allocation_request_line_quantity", "quantity > 0");
                    table.ForeignKey(
                        name: "FK_allocation_request_line_allocation_request_allocation_reque~",
                        column: x => x.allocation_request_id,
                        principalTable: "allocation_request",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_allocation_allocation_request_id",
                table: "allocation",
                column: "allocation_request_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_allocation_request_code",
                table: "allocation_request",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_allocation_request_requesting_custodian_id",
                table: "allocation_request",
                column: "requesting_custodian_id");

            migrationBuilder.CreateIndex(
                name: "IX_allocation_request_superior_custodian_id_status",
                table: "allocation_request",
                columns: new[] { "superior_custodian_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_allocation_request_line_allocation_request_id_template_id",
                table: "allocation_request_line",
                columns: new[] { "allocation_request_id", "template_id" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_allocation_allocation_request_allocation_request_id",
                table: "allocation",
                column: "allocation_request_id",
                principalTable: "allocation_request",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_allocation_allocation_request_allocation_request_id",
                table: "allocation");

            migrationBuilder.DropTable(
                name: "allocation_request_line");

            migrationBuilder.DropTable(
                name: "allocation_request");

            migrationBuilder.DropIndex(
                name: "IX_allocation_allocation_request_id",
                table: "allocation");

            migrationBuilder.DropColumn(
                name: "allocation_request_id",
                table: "allocation");
        }
    }
}
