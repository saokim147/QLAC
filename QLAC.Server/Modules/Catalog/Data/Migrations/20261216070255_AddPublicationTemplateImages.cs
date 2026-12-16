using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace QLAC.Server.Modules.Catalog.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddPublicationTemplateImages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "publication_template_image",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    template_id = table.Column<long>(type: "bigint", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    ply_number = table.Column<int>(type: "integer", nullable: true),
                    caption = table.Column<string>(type: "text", nullable: true),
                    storage_key = table.Column<string>(type: "text", nullable: false),
                    file_name = table.Column<string>(type: "text", nullable: false),
                    content_type = table.Column<string>(type: "text", nullable: false),
                    byte_size = table.Column<long>(type: "bigint", nullable: false),
                    sha256_hash = table.Column<string>(type: "text", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    uploaded_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_publication_template_image", x => x.id);
                    table.CheckConstraint("ck_template_image_kind", "kind IN ('FRONT','BACK','PLY','SPECIMEN')");
                    table.CheckConstraint("ck_template_image_ply", "(kind = 'PLY' AND ply_number IS NOT NULL AND ply_number > 0) OR (kind <> 'PLY' AND ply_number IS NULL)");
                    table.CheckConstraint("ck_template_image_size", "byte_size > 0");
                    table.ForeignKey(
                        name: "FK_publication_template_image_publication_template_template_id",
                        column: x => x.template_id,
                        principalTable: "publication_template",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_publication_template_image_storage_key",
                table: "publication_template_image",
                column: "storage_key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_publication_template_image_template_id_sort_order_id",
                table: "publication_template_image",
                columns: new[] { "template_id", "sort_order", "id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "publication_template_image");
        }
    }
}
