using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    public partial class AddTemporaryDeclaration : Migration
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
                name: "temporary_declaration_id",
                table: "serial_holding",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "issued_quantity",
                table: "quantity_balance",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "temporary_declaration",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    holder_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    declaring_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    issued_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    source = table.Column<string>(type: "text", nullable: false),
                    status = table.Column<string>(type: "text", nullable: false),
                    recorded_by = table.Column<string>(type: "text", nullable: false),
                    recorded_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    cancelled_by = table.Column<string>(type: "text", nullable: true),
                    cancelled_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    cancel_reason = table.Column<string>(type: "text", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_temporary_declaration", x => x.id);
                    table.CheckConstraint("ck_temporary_declaration_source", "source IN ('PHONE','FAX','QUICK_REPORT')");
                    table.CheckConstraint("ck_temporary_declaration_status", "status IN ('RECORDED','CANCELLED')");
                    table.ForeignKey(
                        name: "FK_temporary_declaration_custodian_declaring_custodian_id",
                        column: x => x.declaring_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_temporary_declaration_custodian_holder_custodian_id",
                        column: x => x.holder_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "temporary_declaration_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    temporary_declaration_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    seq_from = table.Column<long>(type: "bigint", nullable: true),
                    seq_to = table.Column<long>(type: "bigint", nullable: true),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_temporary_declaration_line", x => x.id);
                    table.CheckConstraint("ck_temporary_declaration_line_quantity", "quantity > 0");
                    table.CheckConstraint("ck_temporary_declaration_line_serials", "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR (seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
                    table.ForeignKey(
                        name: "FK_temporary_declaration_line_temporary_declaration_temporary_~",
                        column: x => x.temporary_declaration_id,
                        principalTable: "temporary_declaration",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_serial_holding_temporary_declaration_id",
                table: "serial_holding",
                column: "temporary_declaration_id");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id) = 0) OR (status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1 AND temporary_declaration_id IS NULL) OR (status = 'ISSUED' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 0 AND temporary_declaration_id IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_quantity_balance_non_negative",
                table: "quantity_balance",
                sql: "available_quantity >= 0 AND in_transit_quantity >= 0 AND issued_quantity >= 0");

            migrationBuilder.CreateIndex(
                name: "IX_temporary_declaration_declaring_custodian_id",
                table: "temporary_declaration",
                column: "declaring_custodian_id");

            migrationBuilder.CreateIndex(
                name: "IX_temporary_declaration_holder_custodian_id_status",
                table: "temporary_declaration",
                columns: new[] { "holder_custodian_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_temporary_declaration_line_temporary_declaration_id",
                table: "temporary_declaration_line",
                column: "temporary_declaration_id");

            migrationBuilder.AddForeignKey(
                name: "FK_serial_holding_temporary_declaration_temporary_declaration_~",
                table: "serial_holding",
                column: "temporary_declaration_id",
                principalTable: "temporary_declaration",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_serial_holding_temporary_declaration_temporary_declaration_~",
                table: "serial_holding");

            migrationBuilder.DropTable(
                name: "temporary_declaration_line");

            migrationBuilder.DropTable(
                name: "temporary_declaration");

            migrationBuilder.DropIndex(
                name: "IX_serial_holding_temporary_declaration_id",
                table: "serial_holding");

            migrationBuilder.DropCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding");

            migrationBuilder.DropCheckConstraint(
                name: "ck_quantity_balance_non_negative",
                table: "quantity_balance");

            migrationBuilder.DropColumn(
                name: "temporary_declaration_id",
                table: "serial_holding");

            migrationBuilder.DropColumn(
                name: "issued_quantity",
                table: "quantity_balance");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 0) OR (status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_quantity_balance_non_negative",
                table: "quantity_balance",
                sql: "available_quantity >= 0 AND in_transit_quantity >= 0");
        }
    }
}
