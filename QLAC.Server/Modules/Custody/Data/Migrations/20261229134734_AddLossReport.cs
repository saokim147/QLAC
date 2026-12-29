using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    public partial class AddLossReport : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding");

            migrationBuilder.DropCheckConstraint(
                name: "ck_quantity_balance_non_negative",
                table: "quantity_balance");

            migrationBuilder.AddColumn<long>(
                name: "loss_report_id",
                table: "serial_holding",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "damaged_quantity",
                table: "quantity_balance",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "lost_quantity",
                table: "quantity_balance",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "loss_report",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    approver_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    retail_agent_id = table.Column<long>(type: "bigint", nullable: true),
                    discovered_on = table.Column<DateOnly>(type: "date", nullable: false),
                    reason = table.Column<string>(type: "text", nullable: false),
                    status = table.Column<string>(type: "text", nullable: false),
                    reported_by = table.Column<string>(type: "text", nullable: false),
                    reported_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    decided_by = table.Column<string>(type: "text", nullable: true),
                    decided_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    rejection_reason = table.Column<string>(type: "text", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_loss_report", x => x.id);
                    table.CheckConstraint("ck_loss_report_kind", "kind IN ('LOST','DAMAGED')");
                    table.CheckConstraint("ck_loss_report_status", "status IN ('PENDING','APPROVED','REJECTED')");
                    table.ForeignKey(
                        name: "FK_loss_report_custodian_approver_custodian_id",
                        column: x => x.approver_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_loss_report_custodian_custodian_id",
                        column: x => x.custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_loss_report_retail_agent_retail_agent_id",
                        column: x => x.retail_agent_id,
                        principalTable: "retail_agent",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "loss_report_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    loss_report_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    seq_from = table.Column<long>(type: "bigint", nullable: true),
                    seq_to = table.Column<long>(type: "bigint", nullable: true),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_loss_report_line", x => x.id);
                    table.CheckConstraint("ck_loss_report_line_quantity", "quantity > 0");
                    table.CheckConstraint("ck_loss_report_line_serials", "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR (seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
                    table.ForeignKey(
                        name: "FK_loss_report_line_loss_report_loss_report_id",
                        column: x => x.loss_report_id,
                        principalTable: "loss_report",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_serial_holding_loss_report_id",
                table: "serial_holding",
                column: "loss_report_id");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, retail_agent_id, loss_report_id) = 0) OR (status = 'WITH_AGENT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, loss_report_id) = 0 AND retail_agent_id IS NOT NULL) OR (status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1 AND num_nonnulls(temporary_declaration_id, retail_agent_id, loss_report_id) = 0) OR (status = 'ISSUED' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, loss_report_id) = 0 AND temporary_declaration_id IS NOT NULL) OR (status IN ('LOST','DAMAGED') AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, retail_agent_id) = 0 AND loss_report_id IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_quantity_balance_non_negative",
                table: "quantity_balance",
                sql: "available_quantity >= 0 AND in_transit_quantity >= 0 AND issued_quantity >= 0 AND lost_quantity >= 0 AND damaged_quantity >= 0");

            migrationBuilder.CreateIndex(
                name: "IX_loss_report_approver_custodian_id_status",
                table: "loss_report",
                columns: new[] { "approver_custodian_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_loss_report_code",
                table: "loss_report",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_loss_report_custodian_id_status",
                table: "loss_report",
                columns: new[] { "custodian_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_loss_report_retail_agent_id",
                table: "loss_report",
                column: "retail_agent_id");

            migrationBuilder.CreateIndex(
                name: "IX_loss_report_line_loss_report_id",
                table: "loss_report_line",
                column: "loss_report_id");

            migrationBuilder.AddForeignKey(
                name: "FK_serial_holding_loss_report_loss_report_id",
                table: "serial_holding",
                column: "loss_report_id",
                principalTable: "loss_report",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_serial_holding_loss_report_loss_report_id",
                table: "serial_holding");

            migrationBuilder.DropTable(
                name: "loss_report_line");

            migrationBuilder.DropTable(
                name: "loss_report");

            migrationBuilder.DropIndex(
                name: "IX_serial_holding_loss_report_id",
                table: "serial_holding");

            migrationBuilder.DropCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding");

            migrationBuilder.DropCheckConstraint(
                name: "ck_quantity_balance_non_negative",
                table: "quantity_balance");

            migrationBuilder.DropColumn(
                name: "loss_report_id",
                table: "serial_holding");

            migrationBuilder.DropColumn(
                name: "damaged_quantity",
                table: "quantity_balance");

            migrationBuilder.DropColumn(
                name: "lost_quantity",
                table: "quantity_balance");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, retail_agent_id) = 0) OR (status = 'WITH_AGENT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id) = 0 AND retail_agent_id IS NOT NULL) OR (status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1 AND num_nonnulls(temporary_declaration_id, retail_agent_id) = 0) OR (status = 'ISSUED' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 0 AND temporary_declaration_id IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_quantity_balance_non_negative",
                table: "quantity_balance",
                sql: "available_quantity >= 0 AND in_transit_quantity >= 0 AND issued_quantity >= 0");
        }
    }
}
