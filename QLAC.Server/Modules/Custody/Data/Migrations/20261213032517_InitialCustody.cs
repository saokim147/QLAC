using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    /// <inheritdoc />
    public partial class InitialCustody : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "allocation",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    from_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    to_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    receiving_agent_code = table.Column<string>(type: "text", nullable: true),
                    allocated_on = table.Column<DateOnly>(type: "date", nullable: false),
                    status = table.Column<string>(type: "text", nullable: false),
                    recorded_by = table.Column<string>(type: "text", nullable: false),
                    confirmed_by = table.Column<string>(type: "text", nullable: true),
                    confirmed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_allocation", x => x.id);
                    table.CheckConstraint("ck_allocation_custodians", "from_custodian_id <> to_custodian_id");
                    table.CheckConstraint("ck_allocation_status", "status IN ('PENDING_CONFIRMATION','CONFIRMED')");
                });

            migrationBuilder.CreateTable(
                name: "quantity_balance",
                columns: table => new
                {
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    management_unit_id = table.Column<long>(type: "bigint", nullable: false),
                    available_quantity = table.Column<int>(type: "integer", nullable: false),
                    in_transit_quantity = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_quantity_balance", x => new { x.template_id, x.custodian_id });
                    table.CheckConstraint("ck_quantity_balance_non_negative", "available_quantity >= 0 AND in_transit_quantity >= 0");
                });

            migrationBuilder.CreateTable(
                name: "stock_receipt",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    receiving_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    received_on = table.Column<DateOnly>(type: "date", nullable: false),
                    recorded_by = table.Column<string>(type: "text", nullable: false),
                    attachment_ref = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_stock_receipt", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "allocation_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    allocation_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    packaging_unit_id = table.Column<long>(type: "bigint", nullable: false),
                    serial_count = table.Column<int>(type: "integer", nullable: true),
                    seq_from = table.Column<long>(type: "bigint", nullable: true),
                    seq_to = table.Column<long>(type: "bigint", nullable: true),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_allocation_line", x => x.id);
                    table.CheckConstraint("ck_allocation_line_quantity", "quantity > 0");
                    table.CheckConstraint("ck_allocation_line_serials", "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL AND serial_count IS NULL) OR (seq_from IS NOT NULL AND seq_to IS NOT NULL AND seq_from <= seq_to AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND serial_count = (seq_to - seq_from + 1))");
                    table.ForeignKey(
                        name: "FK_allocation_line_allocation_allocation_id",
                        column: x => x.allocation_id,
                        principalTable: "allocation",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "serial_holding",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    seq_from = table.Column<long>(type: "bigint", nullable: false),
                    seq_to = table.Column<long>(type: "bigint", nullable: false),
                    serial_from = table.Column<string>(type: "text", nullable: false),
                    serial_to = table.Column<string>(type: "text", nullable: false),
                    status = table.Column<string>(type: "text", nullable: false),
                    locked_by_allocation_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_serial_holding", x => x.id);
                    table.CheckConstraint("ck_serial_holding_range", "seq_from <= seq_to");
                    table.CheckConstraint("ck_serial_holding_status", "(status = 'AVAILABLE' AND locked_by_allocation_id IS NULL) OR (status = 'IN_TRANSIT' AND locked_by_allocation_id IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_serial_holding_allocation_locked_by_allocation_id",
                        column: x => x.locked_by_allocation_id,
                        principalTable: "allocation",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "stock_receipt_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    stock_receipt_id = table.Column<long>(type: "bigint", nullable: false),
                    print_batch_id = table.Column<long>(type: "bigint", nullable: true),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    packaging_unit_id = table.Column<long>(type: "bigint", nullable: false),
                    serial_count = table.Column<int>(type: "integer", nullable: true),
                    seq_from = table.Column<long>(type: "bigint", nullable: true),
                    seq_to = table.Column<long>(type: "bigint", nullable: true),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true),
                    unit_price = table.Column<decimal>(type: "numeric(19,4)", precision: 19, scale: 4, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_stock_receipt_line", x => x.id);
                    table.CheckConstraint("ck_stock_receipt_line_quantity", "quantity > 0");
                    table.CheckConstraint("ck_stock_receipt_line_serials", "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL AND serial_count IS NULL) OR (seq_from IS NOT NULL AND seq_to IS NOT NULL AND seq_from <= seq_to AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND serial_count = (seq_to - seq_from + 1))");
                    table.ForeignKey(
                        name: "FK_stock_receipt_line_stock_receipt_stock_receipt_id",
                        column: x => x.stock_receipt_id,
                        principalTable: "stock_receipt",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_allocation_code",
                table: "allocation",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_allocation_line_allocation_id",
                table: "allocation_line",
                column: "allocation_id");

            migrationBuilder.CreateIndex(
                name: "IX_serial_holding_locked_by_allocation_id",
                table: "serial_holding",
                column: "locked_by_allocation_id");

            migrationBuilder.CreateIndex(
                name: "IX_serial_holding_template_id_custodian_id_status_seq_from",
                table: "serial_holding",
                columns: new[] { "template_id", "custodian_id", "status", "seq_from" });

            migrationBuilder.CreateIndex(
                name: "IX_stock_receipt_code",
                table: "stock_receipt",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_stock_receipt_line_stock_receipt_id",
                table: "stock_receipt_line",
                column: "stock_receipt_id");

            migrationBuilder.CreateIndex(
                name: "IX_stock_receipt_line_template_id_seq_from_seq_to",
                table: "stock_receipt_line",
                columns: new[] { "template_id", "seq_from", "seq_to" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "allocation_line");

            migrationBuilder.DropTable(
                name: "quantity_balance");

            migrationBuilder.DropTable(
                name: "serial_holding");

            migrationBuilder.DropTable(
                name: "stock_receipt_line");

            migrationBuilder.DropTable(
                name: "allocation");

            migrationBuilder.DropTable(
                name: "stock_receipt");
        }
    }
}
