using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    public partial class AddAgentTransfer : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding");

            migrationBuilder.AddColumn<long>(
                name: "retail_agent_id",
                table: "temporary_declaration",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "retail_agent_id",
                table: "serial_holding",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "agent_quantity_balance",
                columns: table => new
                {
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    retail_agent_id = table.Column<long>(type: "bigint", nullable: false),
                    held_quantity = table.Column<int>(type: "integer", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_agent_quantity_balance", x => new { x.template_id, x.custodian_id, x.retail_agent_id });
                    table.CheckConstraint("ck_agent_quantity_balance_non_negative", "held_quantity >= 0");
                    table.ForeignKey(
                        name: "FK_agent_quantity_balance_custodian_custodian_id",
                        column: x => x.custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_agent_quantity_balance_retail_agent_retail_agent_id",
                        column: x => x.retail_agent_id,
                        principalTable: "retail_agent",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "agent_transfer",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    direction = table.Column<string>(type: "text", nullable: false),
                    custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    retail_agent_id = table.Column<long>(type: "bigint", nullable: false),
                    transferred_on = table.Column<DateOnly>(type: "date", nullable: false),
                    note = table.Column<string>(type: "text", nullable: true),
                    recorded_by = table.Column<string>(type: "text", nullable: false),
                    recorded_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_agent_transfer", x => x.id);
                    table.CheckConstraint("ck_agent_transfer_direction", "direction IN ('TO_AGENT','FROM_AGENT')");
                    table.ForeignKey(
                        name: "FK_agent_transfer_custodian_custodian_id",
                        column: x => x.custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_agent_transfer_retail_agent_retail_agent_id",
                        column: x => x.retail_agent_id,
                        principalTable: "retail_agent",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "agent_transfer_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    agent_transfer_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    seq_from = table.Column<long>(type: "bigint", nullable: true),
                    seq_to = table.Column<long>(type: "bigint", nullable: true),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_agent_transfer_line", x => x.id);
                    table.CheckConstraint("ck_agent_transfer_line_quantity", "quantity > 0");
                    table.CheckConstraint("ck_agent_transfer_line_serials", "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR (seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
                    table.ForeignKey(
                        name: "FK_agent_transfer_line_agent_transfer_agent_transfer_id",
                        column: x => x.agent_transfer_id,
                        principalTable: "agent_transfer",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_temporary_declaration_retail_agent_id",
                table: "temporary_declaration",
                column: "retail_agent_id");

            migrationBuilder.CreateIndex(
                name: "IX_serial_holding_retail_agent_id",
                table: "serial_holding",
                column: "retail_agent_id");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, retail_agent_id) = 0) OR (status = 'WITH_AGENT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id) = 0 AND retail_agent_id IS NOT NULL) OR (status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1 AND num_nonnulls(temporary_declaration_id, retail_agent_id) = 0) OR (status = 'ISSUED' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 0 AND temporary_declaration_id IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_agent_quantity_balance_custodian_id",
                table: "agent_quantity_balance",
                column: "custodian_id");

            migrationBuilder.CreateIndex(
                name: "IX_agent_quantity_balance_retail_agent_id",
                table: "agent_quantity_balance",
                column: "retail_agent_id");

            migrationBuilder.CreateIndex(
                name: "IX_agent_transfer_code",
                table: "agent_transfer",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_agent_transfer_custodian_id",
                table: "agent_transfer",
                column: "custodian_id");

            migrationBuilder.CreateIndex(
                name: "IX_agent_transfer_retail_agent_id",
                table: "agent_transfer",
                column: "retail_agent_id");

            migrationBuilder.CreateIndex(
                name: "IX_agent_transfer_line_agent_transfer_id",
                table: "agent_transfer_line",
                column: "agent_transfer_id");

            migrationBuilder.AddForeignKey(
                name: "FK_serial_holding_retail_agent_retail_agent_id",
                table: "serial_holding",
                column: "retail_agent_id",
                principalTable: "retail_agent",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_temporary_declaration_retail_agent_retail_agent_id",
                table: "temporary_declaration",
                column: "retail_agent_id",
                principalTable: "retail_agent",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_serial_holding_retail_agent_retail_agent_id",
                table: "serial_holding");

            migrationBuilder.DropForeignKey(
                name: "FK_temporary_declaration_retail_agent_retail_agent_id",
                table: "temporary_declaration");

            migrationBuilder.DropTable(
                name: "agent_quantity_balance");

            migrationBuilder.DropTable(
                name: "agent_transfer_line");

            migrationBuilder.DropTable(
                name: "agent_transfer");

            migrationBuilder.DropIndex(
                name: "IX_temporary_declaration_retail_agent_id",
                table: "temporary_declaration");

            migrationBuilder.DropIndex(
                name: "IX_serial_holding_retail_agent_id",
                table: "serial_holding");

            migrationBuilder.DropCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding");

            migrationBuilder.DropColumn(
                name: "retail_agent_id",
                table: "temporary_declaration");

            migrationBuilder.DropColumn(
                name: "retail_agent_id",
                table: "serial_holding");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id) = 0) OR (status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1 AND temporary_declaration_id IS NULL) OR (status = 'ISSUED' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 0 AND temporary_declaration_id IS NOT NULL)");
        }
    }
}
