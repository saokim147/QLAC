using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QLAC.Server.Modules.Catalog.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddPrinterStatus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "status",
                table: "printer",
                type: "text",
                nullable: false,
                defaultValue: "ACTIVE");

            migrationBuilder.AddCheckConstraint(
                name: "ck_printer_status",
                table: "printer",
                sql: "status IN ('ACTIVE','RETIRED')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_printer_status",
                table: "printer");

            migrationBuilder.DropColumn(
                name: "status",
                table: "printer");
        }
    }
}
