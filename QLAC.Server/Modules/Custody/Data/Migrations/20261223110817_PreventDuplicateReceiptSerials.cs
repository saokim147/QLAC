using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    public partial class PreventDuplicateReceiptSerials : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                CREATE EXTENSION IF NOT EXISTS btree_gist;

                ALTER TABLE stock_receipt_line
                    ADD CONSTRAINT ex_stock_receipt_line_serials
                    EXCLUDE USING gist (template_id WITH =, int8range(seq_from, seq_to, '[]') WITH &&)
                    WHERE (seq_from IS NOT NULL);
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("ALTER TABLE stock_receipt_line DROP CONSTRAINT ex_stock_receipt_line_serials;");
        }
    }
}
