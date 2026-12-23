using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    /// <inheritdoc />
    public partial class PreventDuplicateReceiptSerials : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // btree_gist lets a GiST constraint compare template_id with "=".
            // Rows without serials have NULL sequences and are left out.
            // This fails if duplicates already exist; they must be corrected by hand first.
            migrationBuilder.Sql(
                """
                CREATE EXTENSION IF NOT EXISTS btree_gist;

                ALTER TABLE stock_receipt_line
                    ADD CONSTRAINT ex_stock_receipt_line_serials
                    EXCLUDE USING gist (template_id WITH =, int8range(seq_from, seq_to, '[]') WITH &&)
                    WHERE (seq_from IS NOT NULL);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The extension stays: other objects may use it by then.
            migrationBuilder.Sql("ALTER TABLE stock_receipt_line DROP CONSTRAINT ex_stock_receipt_line_serials;");
        }
    }
}
