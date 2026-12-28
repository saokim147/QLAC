using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    public partial class AddVoucherCodeCounter : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "voucher_code_counter",
                columns: table => new
                {
                    prefix = table.Column<string>(type: "text", nullable: false),
                    year = table.Column<int>(type: "integer", nullable: false),
                    last_number = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_voucher_code_counter", x => new { x.prefix, x.year });
                });
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "voucher_code_counter");
        }
    }
}
