using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Catalog.Data.Migrations
{
    /// <inheritdoc />
    public partial class InitialCatalog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "packaging_unit",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_packaging_unit", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "printer",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    tax_code = table.Column<string>(type: "text", nullable: false),
                    address = table.Column<string>(type: "text", nullable: true),
                    business_line = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_printer", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "serial_schema",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    kind = table.Column<string>(type: "text", nullable: false),
                    prefix = table.Column<string>(type: "text", nullable: true),
                    suffix = table.Column<string>(type: "text", nullable: true),
                    sequence_length = table.Column<int>(type: "integer", nullable: false),
                    barcode_type = table.Column<string>(type: "text", nullable: true),
                    has_voluntary_serial = table.Column<bool>(type: "boolean", nullable: false),
                    voluntary_prefix = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_serial_schema", x => x.id);
                    table.CheckConstraint("ck_serial_kind", "kind IN ('EAN13','PLAIN','PREFIXED')");
                });

            migrationBuilder.CreateTable(
                name: "publication_template",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    version = table.Column<int>(type: "integer", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    item_kind = table.Column<string>(type: "text", nullable: false),
                    line_of_business = table.Column<string>(type: "text", nullable: true),
                    insured_object = table.Column<string>(type: "text", nullable: true),
                    insurance_product_ref = table.Column<long>(type: "bigint", nullable: true),
                    promulgation_decision = table.Column<string>(type: "text", nullable: true),
                    approved_at = table.Column<DateOnly>(type: "date", nullable: true),
                    approved_by = table.Column<string>(type: "text", nullable: true),
                    status = table.Column<string>(type: "text", nullable: false),
                    ownership_scope = table.Column<string>(type: "text", nullable: false),
                    owner_unit_id = table.Column<long>(type: "bigint", nullable: true),
                    replaces_template_id = table.Column<long>(type: "bigint", nullable: true),
                    distribution_unit_id = table.Column<long>(type: "bigint", nullable: false),
                    management_unit_id = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_publication_template", x => x.id);
                    table.CheckConstraint("ck_template_kind", "item_kind IN ('PUBLICATION','CERTIFICATE')");
                    table.CheckConstraint("ck_template_status", "status IN ('ACTIVE','RETIRED')");
                    table.ForeignKey(
                        name: "FK_publication_template_packaging_unit_distribution_unit_id",
                        column: x => x.distribution_unit_id,
                        principalTable: "packaging_unit",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_publication_template_packaging_unit_management_unit_id",
                        column: x => x.management_unit_id,
                        principalTable: "packaging_unit",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_publication_template_publication_template_replaces_template~",
                        column: x => x.replaces_template_id,
                        principalTable: "publication_template",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "certificate_template_detail",
                columns: table => new
                {
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    tracking_mode = table.Column<string>(type: "text", nullable: false),
                    serial_schema_id = table.Column<long>(type: "bigint", nullable: true),
                    ply_count = table.Column<int>(type: "integer", nullable: false),
                    content_mode = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_certificate_template_detail", x => x.template_id);
                    table.CheckConstraint("ck_certificate_content", "content_mode IN ('WITH_CONTENT','BLANK')");
                    table.CheckConstraint("ck_certificate_tracking", "tracking_mode = 'QUANTITY' OR (tracking_mode = 'SERIALIZED' AND serial_schema_id IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_certificate_template_detail_publication_template_template_id",
                        column: x => x.template_id,
                        principalTable: "publication_template",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_certificate_template_detail_serial_schema_serial_schema_id",
                        column: x => x.serial_schema_id,
                        principalTable: "serial_schema",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "print_batch",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    template_id = table.Column<long>(type: "bigint", nullable: true),
                    printer_id = table.Column<long>(type: "bigint", nullable: false),
                    printed_on = table.Column<DateOnly>(type: "date", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    quantity_unit_id = table.Column<long>(type: "bigint", nullable: false),
                    unit_cost = table.Column<decimal>(type: "numeric(19,4)", precision: 19, scale: 4, nullable: false),
                    currency = table.Column<string>(type: "text", nullable: false),
                    serial_from = table.Column<string>(type: "text", nullable: true),
                    serial_to = table.Column<string>(type: "text", nullable: true),
                    status = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_print_batch", x => x.id);
                    table.ForeignKey(
                        name: "FK_print_batch_packaging_unit_quantity_unit_id",
                        column: x => x.quantity_unit_id,
                        principalTable: "packaging_unit",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_print_batch_printer_printer_id",
                        column: x => x.printer_id,
                        principalTable: "printer",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_print_batch_publication_template_template_id",
                        column: x => x.template_id,
                        principalTable: "publication_template",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_certificate_template_detail_serial_schema_id",
                table: "certificate_template_detail",
                column: "serial_schema_id");

            migrationBuilder.CreateIndex(
                name: "IX_packaging_unit_name",
                table: "packaging_unit",
                column: "name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_print_batch_printer_id",
                table: "print_batch",
                column: "printer_id");

            migrationBuilder.CreateIndex(
                name: "IX_print_batch_quantity_unit_id",
                table: "print_batch",
                column: "quantity_unit_id");

            migrationBuilder.CreateIndex(
                name: "IX_print_batch_template_id",
                table: "print_batch",
                column: "template_id");

            migrationBuilder.CreateIndex(
                name: "IX_printer_tax_code",
                table: "printer",
                column: "tax_code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_publication_template_code_version",
                table: "publication_template",
                columns: new[] { "code", "version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_publication_template_distribution_unit_id",
                table: "publication_template",
                column: "distribution_unit_id");

            migrationBuilder.CreateIndex(
                name: "IX_publication_template_management_unit_id",
                table: "publication_template",
                column: "management_unit_id");

            migrationBuilder.CreateIndex(
                name: "IX_publication_template_replaces_template_id",
                table: "publication_template",
                column: "replaces_template_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "certificate_template_detail");

            migrationBuilder.DropTable(
                name: "print_batch");

            migrationBuilder.DropTable(
                name: "serial_schema");

            migrationBuilder.DropTable(
                name: "printer");

            migrationBuilder.DropTable(
                name: "publication_template");

            migrationBuilder.DropTable(
                name: "packaging_unit");
        }
    }
}
