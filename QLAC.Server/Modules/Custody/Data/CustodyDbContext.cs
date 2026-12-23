using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace QLAC.Server.Modules.Custody.Data;

public sealed class CustodyDbContext(DbContextOptions<CustodyDbContext> options) : DbContext(options)
{
    public const string QuantityBalanceKey = "PK_quantity_balance";

    public DbSet<StockReceipt> StockReceipts => Set<StockReceipt>();
    public DbSet<StockReceiptLine> StockReceiptLines => Set<StockReceiptLine>();
    public DbSet<Allocation> Allocations => Set<Allocation>();
    public DbSet<AllocationLine> AllocationLines => Set<AllocationLine>();
    public DbSet<SerialHolding> SerialHoldings => Set<SerialHolding>();
    public DbSet<QuantityBalance> QuantityBalances => Set<QuantityBalance>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var receipt = model.Entity<StockReceipt>();
        receipt.ToTable("stock_receipt");
        receipt.HasIndex(r => r.Code).IsUnique();
        receipt.Property(r => r.Id).ValueGeneratedOnAdd();

        var receiptLine = model.Entity<StockReceiptLine>();
        receiptLine.ToTable("stock_receipt_line", t =>
        {
            t.HasCheckConstraint("ck_stock_receipt_line_quantity", "quantity > 0");
            t.HasCheckConstraint(
                "ck_stock_receipt_line_serials",
                "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL AND serial_count IS NULL) OR " +
                "(seq_from IS NOT NULL AND seq_to IS NOT NULL AND seq_from <= seq_to AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND serial_count = (seq_to - seq_from + 1))");
        });
        receiptLine.Property(l => l.UnitPrice).HasPrecision(19, 4);
        receiptLine.HasOne<StockReceipt>()
            .WithMany(r => r.Lines)
            .HasForeignKey(l => l.StockReceiptId)
            .OnDelete(DeleteBehavior.Cascade);
        receiptLine.HasIndex(l => new { l.TemplateId, l.SeqFrom, l.SeqTo });

        var allocation = model.Entity<Allocation>();
        allocation.ToTable("allocation", t =>
        {
            t.HasCheckConstraint("ck_allocation_status", "status IN ('PENDING_CONFIRMATION','CONFIRMED')");
            t.HasCheckConstraint("ck_allocation_custodians", "from_custodian_id <> to_custodian_id");
        });
        allocation.HasIndex(a => a.Code).IsUnique();
        allocation.Property(a => a.Id).ValueGeneratedOnAdd();

        var allocationLine = model.Entity<AllocationLine>();
        allocationLine.ToTable("allocation_line", t =>
        {
            t.HasCheckConstraint("ck_allocation_line_quantity", "quantity > 0");
            t.HasCheckConstraint(
                "ck_allocation_line_serials",
                "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL AND serial_count IS NULL) OR " +
                "(seq_from IS NOT NULL AND seq_to IS NOT NULL AND seq_from <= seq_to AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND serial_count = (seq_to - seq_from + 1))");
        });
        allocationLine.HasOne<Allocation>()
            .WithMany(a => a.Lines)
            .HasForeignKey(l => l.AllocationId)
            .OnDelete(DeleteBehavior.Cascade);

        var holding = model.Entity<SerialHolding>();
        holding.ToTable("serial_holding", t =>
        {
            t.HasCheckConstraint("ck_serial_holding_range", "seq_from <= seq_to");
            t.HasCheckConstraint(
                "ck_serial_holding_status",
                "(status = 'AVAILABLE' AND locked_by_allocation_id IS NULL) OR " +
                "(status = 'IN_TRANSIT' AND locked_by_allocation_id IS NOT NULL)");
        });
        holding.HasOne<Allocation>()
            .WithMany()
            .HasForeignKey(h => h.LockedByAllocationId)
            .OnDelete(DeleteBehavior.Restrict);
        holding.HasIndex(h => new { h.TemplateId, h.CustodianId, h.Status, h.SeqFrom });
        holding.HasIndex(h => h.LockedByAllocationId);

        var balance = model.Entity<QuantityBalance>();
        balance.ToTable("quantity_balance", t =>
        {
            t.HasCheckConstraint("ck_quantity_balance_non_negative", "available_quantity >= 0 AND in_transit_quantity >= 0");
        });
        balance.HasKey(b => new { b.TemplateId, b.CustodianId }).HasName(QuantityBalanceKey);

        // Concurrent stock movements must not overwrite each other: a stale row fails the save.
        holding.Property<uint>("RowVersion").IsRowVersion();
        balance.Property<uint>("RowVersion").IsRowVersion();

        foreach (var entity in model.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                if (property.Name == "RowVersion")
                {
                    // PostgreSQL's built-in row version; no column is added to the table.
                    property.SetColumnName("xmin");
                    continue;
                }

                property.SetColumnName(JsonNamingPolicy.SnakeCaseLower.ConvertName(property.Name));
            }
        }
    }
}

internal sealed class CustodyDbContextFactory : IDesignTimeDbContextFactory<CustodyDbContext>
{
    public CustodyDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<CustodyDbContext>()
            .UseNpgsql("Host=localhost;Database=catalog;Username=postgres;Password=postgres")
            .Options;
        return new CustodyDbContext(options);
    }
}
