using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace QLAC.Server.Modules.Catalog.Data;

public sealed class CatalogDbContext(DbContextOptions<CatalogDbContext> options) : DbContext(options)
{
    public DbSet<PublicationTemplate> PublicationTemplates => Set<PublicationTemplate>();
    public DbSet<CertificateTemplateDetail> CertificateTemplateDetails => Set<CertificateTemplateDetail>();
    public DbSet<PublicationTemplateImage> PublicationTemplateImages => Set<PublicationTemplateImage>();
    public DbSet<SerialSchema> SerialSchemas => Set<SerialSchema>();
    public DbSet<PackagingUnit> PackagingUnits => Set<PackagingUnit>();
    public DbSet<PrintBatch> PrintBatches => Set<PrintBatch>();
    public DbSet<Printer> Printers => Set<Printer>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var template = model.Entity<PublicationTemplate>();
        template.ToTable("publication_template", t =>
        {
            t.HasCheckConstraint("ck_template_kind", "item_kind IN ('PUBLICATION','CERTIFICATE')");
            t.HasCheckConstraint("ck_template_status", "status IN ('ACTIVE','RETIRED')");
        });
        template.HasIndex(t => new { t.Code, t.Version }).IsUnique();
        template.HasOne<PublicationTemplate>().WithOne().HasForeignKey<PublicationTemplate>(t => t.ReplacesTemplateId).OnDelete(DeleteBehavior.Restrict);

        var unit = model.Entity<PackagingUnit>();
        unit.ToTable("packaging_unit");
        unit.HasIndex(u => u.Name).IsUnique();
        template.HasOne<PackagingUnit>().WithMany().HasForeignKey(t => t.DistributionUnitId).OnDelete(DeleteBehavior.Restrict);
        template.HasOne<PackagingUnit>().WithMany().HasForeignKey(t => t.ManagementUnitId).OnDelete(DeleteBehavior.Restrict);
        template.Property(t => t.Id).ValueGeneratedOnAdd();

        var detail = model.Entity<CertificateTemplateDetail>();
        detail.ToTable("certificate_template_detail", t =>
        {
            t.HasCheckConstraint("ck_certificate_tracking", "tracking_mode = 'QUANTITY' OR (tracking_mode = 'SERIALIZED' AND serial_schema_id IS NOT NULL)");
            t.HasCheckConstraint("ck_certificate_content", "content_mode IN ('WITH_CONTENT','BLANK')");
        });
        detail.HasKey(d => d.TemplateId);
        detail.HasOne<PublicationTemplate>().WithOne(t => t.CertificateDetail).HasForeignKey<CertificateTemplateDetail>(d => d.TemplateId);
        detail.HasOne<SerialSchema>().WithMany().HasForeignKey(d => d.SerialSchemaId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<SerialSchema>().ToTable("serial_schema", t => t.HasCheckConstraint("ck_serial_kind", "kind IN ('EAN13','PLAIN','PREFIXED')"));

        var templateImage = model.Entity<PublicationTemplateImage>();
        templateImage.ToTable("publication_template_image", t =>
        {
            t.HasCheckConstraint("ck_template_image_kind", "kind IN ('FRONT','BACK','PLY','SPECIMEN')");
            t.HasCheckConstraint("ck_template_image_ply",
                "(kind = 'PLY' AND ply_number IS NOT NULL AND ply_number > 0) OR (kind <> 'PLY' AND ply_number IS NULL)");
            t.HasCheckConstraint("ck_template_image_size", "byte_size > 0");
        });
        templateImage.Property(i => i.Id).ValueGeneratedOnAdd();
        templateImage.HasIndex(i => i.StorageKey).IsUnique();
        templateImage.HasIndex(i => new { i.TemplateId, i.SortOrder, i.Id });
        templateImage.HasOne<PublicationTemplate>()
            .WithMany(t => t.Images)
            .HasForeignKey(i => i.TemplateId)
            .OnDelete(DeleteBehavior.Cascade);

        var printer = model.Entity<Printer>();
        printer.ToTable("printer", t =>
        {
            t.HasCheckConstraint("ck_printer_status", "status IN ('ACTIVE','RETIRED')");
        });
        printer.Property(p => p.Status).HasDefaultValue("ACTIVE");
        printer.HasIndex(p => p.TaxCode).IsUnique();
        var batch = model.Entity<PrintBatch>();
        batch.ToTable("print_batch");
        batch.Property(b => b.UnitCost).HasPrecision(19, 4);
        batch.Ignore(b => b.Receiving);
        batch.HasOne<Printer>().WithMany().HasForeignKey(b => b.PrinterId).OnDelete(DeleteBehavior.Restrict);
        batch.HasOne<PublicationTemplate>().WithMany().HasForeignKey(b => b.TemplateId).OnDelete(DeleteBehavior.Restrict);
        batch.HasOne<PackagingUnit>().WithMany().HasForeignKey(b => b.QuantityUnitId).OnDelete(DeleteBehavior.Restrict);



        foreach (var entity in model.Model.GetEntityTypes())
            foreach (var property in entity.GetProperties())
                property.SetColumnName(JsonNamingPolicy.SnakeCaseLower.ConvertName(property.Name));
    }
}
