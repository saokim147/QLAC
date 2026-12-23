using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddRecall : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding");

            migrationBuilder.AddColumn<long>(
                name: "locked_by_recall_id",
                table: "serial_holding",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "custodian",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false),
                    parent_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_custodian", x => x.id);
                    table.ForeignKey(
                        name: "FK_custodian_custodian_parent_id",
                        column: x => x.parent_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "recall",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    superior_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    subordinate_custodian_id = table.Column<long>(type: "bigint", nullable: false),
                    requested_on = table.Column<DateOnly>(type: "date", nullable: false),
                    due_on = table.Column<DateOnly>(type: "date", nullable: true),
                    reason = table.Column<string>(type: "text", nullable: false),
                    status = table.Column<string>(type: "text", nullable: false),
                    requested_by = table.Column<string>(type: "text", nullable: false),
                    requested_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    closed_by = table.Column<string>(type: "text", nullable: true),
                    closed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    close_reason = table.Column<string>(type: "text", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_recall", x => x.id);
                    table.CheckConstraint("ck_recall_status", "status IN ('REQUESTED','RETURNED','CONFIRMED','CANCELLED','REJECTED')");
                    table.ForeignKey(
                        name: "FK_recall_custodian_subordinate_custodian_id",
                        column: x => x.subordinate_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_recall_custodian_superior_custodian_id",
                        column: x => x.superior_custodian_id,
                        principalTable: "custodian",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "recall_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    recall_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_recall_line", x => x.id);
                    table.CheckConstraint("ck_recall_line_quantity", "quantity > 0");
                    table.ForeignKey(
                        name: "FK_recall_line_recall_recall_id",
                        column: x => x.recall_id,
                        principalTable: "recall",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "recall_return",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    recall_id = table.Column<long>(type: "bigint", nullable: false),
                    returned_on = table.Column<DateOnly>(type: "date", nullable: false),
                    schedule_ref = table.Column<string>(type: "text", nullable: true),
                    shortfall_reason = table.Column<string>(type: "text", nullable: true),
                    returned_by = table.Column<string>(type: "text", nullable: false),
                    returned_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    sent_back_by = table.Column<string>(type: "text", nullable: true),
                    sent_back_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    sent_back_reason = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_recall_return", x => x.id);
                    table.ForeignKey(
                        name: "FK_recall_return_recall_recall_id",
                        column: x => x.recall_id,
                        principalTable: "recall",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "recall_return_line",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    recall_return_id = table.Column<long>(type: "bigint", nullable: false),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    seq_from = table.Column<long>(type: "bigint", nullable: true),
                    seq_to = table.Column<long>(type: "bigint", nullable: true),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_recall_return_line", x => x.id);
                    table.CheckConstraint("ck_recall_return_line_quantity", "quantity > 0");
                    table.CheckConstraint("ck_recall_return_line_serials", "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR (seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
                    table.ForeignKey(
                        name: "FK_recall_return_line_recall_return_recall_return_id",
                        column: x => x.recall_return_id,
                        principalTable: "recall_return",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.InsertData(
                table: "custodian",
                columns: new[] { "id", "parent_id" },
                values: new object[,]
                {
                    { 1L, null },
                    { 2L, 1L },
                    { 3L, 1L },
                    { 4L, 1L },
                    { 101L, 2L },
                    { 102L, 3L },
                    { 201L, 101L }
                });

            migrationBuilder.CreateIndex(
                name: "IX_serial_holding_locked_by_recall_id",
                table: "serial_holding",
                column: "locked_by_recall_id");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 0) OR (status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1)");

            migrationBuilder.CreateIndex(
                name: "IX_custodian_parent_id",
                table: "custodian",
                column: "parent_id");

            migrationBuilder.CreateIndex(
                name: "IX_recall_code",
                table: "recall",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_recall_subordinate_custodian_id_status",
                table: "recall",
                columns: new[] { "subordinate_custodian_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_recall_superior_custodian_id",
                table: "recall",
                column: "superior_custodian_id");

            migrationBuilder.CreateIndex(
                name: "IX_recall_line_recall_id_template_id",
                table: "recall_line",
                columns: new[] { "recall_id", "template_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_recall_return_recall_id",
                table: "recall_return",
                column: "recall_id");

            migrationBuilder.CreateIndex(
                name: "IX_recall_return_line_recall_return_id",
                table: "recall_return_line",
                column: "recall_return_id");

            migrationBuilder.AddForeignKey(
                name: "FK_serial_holding_recall_locked_by_recall_id",
                table: "serial_holding",
                column: "locked_by_recall_id",
                principalTable: "recall",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_serial_holding_recall_locked_by_recall_id",
                table: "serial_holding");

            migrationBuilder.DropTable(
                name: "recall_line");

            migrationBuilder.DropTable(
                name: "recall_return_line");

            migrationBuilder.DropTable(
                name: "recall_return");

            migrationBuilder.DropTable(
                name: "recall");

            migrationBuilder.DropTable(
                name: "custodian");

            migrationBuilder.DropIndex(
                name: "IX_serial_holding_locked_by_recall_id",
                table: "serial_holding");

            migrationBuilder.DropCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding");

            migrationBuilder.DropColumn(
                name: "locked_by_recall_id",
                table: "serial_holding");

            migrationBuilder.AddCheckConstraint(
                name: "ck_serial_holding_status",
                table: "serial_holding",
                sql: "(status = 'AVAILABLE' AND locked_by_allocation_id IS NULL) OR (status = 'IN_TRANSIT' AND locked_by_allocation_id IS NOT NULL)");
        }
    }
}
