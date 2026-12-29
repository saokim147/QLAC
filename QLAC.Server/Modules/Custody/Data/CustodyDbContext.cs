using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace QLAC.Server.Modules.Custody.Data;

public sealed class CustodyDbContext(DbContextOptions<CustodyDbContext> options) : DbContext(options)
{
    public const string QuantityBalanceKey = "PK_quantity_balance";

    public const string AgentQuantityBalanceKey = "PK_agent_quantity_balance";

    public const string ReceiptSerialsKey = "ex_stock_receipt_line_serials";

    public DbSet<StockReceipt> StockReceipts => Set<StockReceipt>();
    public DbSet<StockReceiptLine> StockReceiptLines => Set<StockReceiptLine>();
    public DbSet<Allocation> Allocations => Set<Allocation>();
    public DbSet<AllocationLine> AllocationLines => Set<AllocationLine>();
    public DbSet<AllocationRequest> AllocationRequests => Set<AllocationRequest>();
    public DbSet<Custodian> Custodians => Set<Custodian>();
    public DbSet<Recall> Recalls => Set<Recall>();
    public DbSet<LossReport> LossReports => Set<LossReport>();
    public DbSet<TemporaryDeclaration> TemporaryDeclarations => Set<TemporaryDeclaration>();
    public DbSet<RetailAgent> RetailAgents => Set<RetailAgent>();
    public DbSet<AgencyContract> AgencyContracts => Set<AgencyContract>();
    public DbSet<AgentTransfer> AgentTransfers => Set<AgentTransfer>();
    public DbSet<AgentQuantityBalance> AgentQuantityBalances => Set<AgentQuantityBalance>();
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

        allocation.HasMany(a => a.Adjustments).WithOne().HasForeignKey(x => x.AllocationId).OnDelete(DeleteBehavior.Cascade);
        var adjustment = model.Entity<AllocationAdjustment>();
        adjustment.ToTable("allocation_adjustment");
        adjustment.HasMany(x => x.PreviousLines).WithOne().HasForeignKey(l => l.AllocationAdjustmentId).OnDelete(DeleteBehavior.Cascade);
        model.Entity<AllocationAdjustmentLine>().ToTable("allocation_adjustment_line");

        var codeCounter = model.Entity<VoucherCodeCounter>();
        codeCounter.ToTable("voucher_code_counter");
        codeCounter.HasKey(c => new { c.Prefix, c.Year });

        var custodian = model.Entity<Custodian>();
        custodian.ToTable("custodian");
        custodian.Property(c => c.Id).ValueGeneratedNever();
        custodian.HasOne<Custodian>()
            .WithMany()
            .HasForeignKey(c => c.ParentId)
            .OnDelete(DeleteBehavior.Restrict);
        custodian.HasData(
            new Custodian { Id = 1 },
            new Custodian { Id = 2, ParentId = 1 },
            new Custodian { Id = 3, ParentId = 1 },
            new Custodian { Id = 4, ParentId = 1 },
            new Custodian { Id = 101, ParentId = 2 },
            new Custodian { Id = 102, ParentId = 3 });

        var request = model.Entity<AllocationRequest>();
        request.ToTable("allocation_request", t => t.HasCheckConstraint(
            "ck_allocation_request_status", "status IN ('REQUESTED','ALLOCATED','REJECTED','WITHDRAWN')"));
        request.HasIndex(r => r.Code).IsUnique();
        request.HasIndex(r => new { r.SuperiorCustodianId, r.Status });
        request.HasOne<Custodian>().WithMany().HasForeignKey(r => r.RequestingCustodianId).OnDelete(DeleteBehavior.Restrict);
        request.HasOne<Custodian>().WithMany().HasForeignKey(r => r.SuperiorCustodianId).OnDelete(DeleteBehavior.Restrict);
        request.HasMany(r => r.Lines).WithOne().HasForeignKey(l => l.AllocationRequestId).OnDelete(DeleteBehavior.Cascade);
        request.HasOne(r => r.Allocation).WithOne().HasForeignKey<Allocation>(a => a.AllocationRequestId).OnDelete(DeleteBehavior.Restrict);

        var requestLine = model.Entity<AllocationRequestLine>();
        requestLine.ToTable("allocation_request_line", t => t.HasCheckConstraint("ck_allocation_request_line_quantity", "quantity > 0"));
        requestLine.HasIndex(l => new { l.AllocationRequestId, l.TemplateId }).IsUnique();

        var recall = model.Entity<Recall>();
        recall.ToTable("recall", t => t.HasCheckConstraint(
            "ck_recall_status", "status IN ('REQUESTED','RETURNED','CONFIRMED','CANCELLED','REJECTED')"));
        recall.HasIndex(r => r.Code).IsUnique();
        recall.HasIndex(r => new { r.SubordinateCustodianId, r.Status });
        recall.HasOne<Custodian>().WithMany().HasForeignKey(r => r.SuperiorCustodianId).OnDelete(DeleteBehavior.Restrict);
        recall.HasOne<Custodian>().WithMany().HasForeignKey(r => r.SubordinateCustodianId).OnDelete(DeleteBehavior.Restrict);
        recall.HasMany(r => r.Lines).WithOne().HasForeignKey(l => l.RecallId).OnDelete(DeleteBehavior.Cascade);
        recall.HasMany(r => r.Returns).WithOne().HasForeignKey(x => x.RecallId).OnDelete(DeleteBehavior.Cascade);

        var recallLine = model.Entity<RecallLine>();
        recallLine.ToTable("recall_line", t => t.HasCheckConstraint("ck_recall_line_quantity", "quantity > 0"));
        recallLine.HasIndex(l => new { l.RecallId, l.TemplateId }).IsUnique();

        var recallReturn = model.Entity<RecallReturn>();
        recallReturn.ToTable("recall_return");
        recallReturn.HasMany(x => x.Lines).WithOne().HasForeignKey(l => l.RecallReturnId).OnDelete(DeleteBehavior.Cascade);

        model.Entity<RecallReturnLine>().ToTable("recall_return_line", t =>
        {
            t.HasCheckConstraint("ck_recall_return_line_quantity", "quantity > 0");
            t.HasCheckConstraint(
                "ck_recall_return_line_serials",
                "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR " +
                "(seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
        });

        var declaration = model.Entity<TemporaryDeclaration>();
        declaration.ToTable("temporary_declaration", t =>
        {
            t.HasCheckConstraint("ck_temporary_declaration_status", "status IN ('RECORDED','CANCELLED')");
            t.HasCheckConstraint("ck_temporary_declaration_source", "source IN ('PHONE','FAX','QUICK_REPORT')");
        });
        declaration.HasIndex(d => new { d.HolderCustodianId, d.Status });
        declaration.HasOne<Custodian>().WithMany().HasForeignKey(d => d.HolderCustodianId).OnDelete(DeleteBehavior.Restrict);
        declaration.HasOne<Custodian>().WithMany().HasForeignKey(d => d.DeclaringCustodianId).OnDelete(DeleteBehavior.Restrict);
        declaration.HasOne(d => d.RetailAgent).WithMany().HasForeignKey(d => d.RetailAgentId).OnDelete(DeleteBehavior.Restrict);
        declaration.HasMany(d => d.Lines).WithOne().HasForeignKey(l => l.TemporaryDeclarationId).OnDelete(DeleteBehavior.Cascade);

        model.Entity<TemporaryDeclarationLine>().ToTable("temporary_declaration_line", t =>
        {
            t.HasCheckConstraint("ck_temporary_declaration_line_quantity", "quantity > 0");
            t.HasCheckConstraint(
                "ck_temporary_declaration_line_serials",
                "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR " +
                "(seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
        });

        var lossReport = model.Entity<LossReport>();
        lossReport.ToTable("loss_report", t =>
        {
            t.HasCheckConstraint("ck_loss_report_kind", "kind IN ('LOST','DAMAGED')");
            t.HasCheckConstraint("ck_loss_report_status", "status IN ('PENDING','APPROVED','REJECTED')");
        });
        lossReport.HasIndex(r => r.Code).IsUnique();
        lossReport.HasIndex(r => new { r.CustodianId, r.Status });
        lossReport.HasIndex(r => new { r.ApproverCustodianId, r.Status });
        lossReport.HasOne<Custodian>().WithMany().HasForeignKey(r => r.CustodianId).OnDelete(DeleteBehavior.Restrict);
        lossReport.HasOne<Custodian>().WithMany().HasForeignKey(r => r.ApproverCustodianId).OnDelete(DeleteBehavior.Restrict);
        lossReport.HasOne(r => r.RetailAgent).WithMany().HasForeignKey(r => r.RetailAgentId).OnDelete(DeleteBehavior.Restrict);
        lossReport.HasMany(r => r.Lines).WithOne().HasForeignKey(l => l.LossReportId).OnDelete(DeleteBehavior.Cascade);

        model.Entity<LossReportLine>().ToTable("loss_report_line", t =>
        {
            t.HasCheckConstraint("ck_loss_report_line_quantity", "quantity > 0");
            t.HasCheckConstraint(
                "ck_loss_report_line_serials",
                "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR " +
                "(seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
        });

        var agent = model.Entity<RetailAgent>();
        agent.ToTable("retail_agent");
        agent.HasIndex(a => a.Code).IsUnique();
        agent.HasOne<Custodian>().WithMany().HasForeignKey(a => a.ManagingCustodianId).OnDelete(DeleteBehavior.Restrict);
        agent.HasMany(a => a.Contracts).WithOne().HasForeignKey(c => c.RetailAgentId).OnDelete(DeleteBehavior.Cascade);

        var contract = model.Entity<AgencyContract>();
        contract.ToTable("agency_contract", t =>
        {
            t.HasCheckConstraint("ck_agency_contract_dates", "ends_on IS NULL OR ends_on >= starts_on");
            t.HasCheckConstraint(
                "ck_agency_contract_termination",
                "num_nonnulls(terminated_on, terminated_by, termination_reason) IN (0, 3)");
        });
        contract.HasIndex(c => c.ContractNumber).IsUnique();

        var transfer = model.Entity<AgentTransfer>();
        transfer.ToTable("agent_transfer", t =>
            t.HasCheckConstraint("ck_agent_transfer_direction", "direction IN ('TO_AGENT','FROM_AGENT')"));
        transfer.HasIndex(t => t.Code).IsUnique();
        transfer.HasOne<Custodian>().WithMany().HasForeignKey(t => t.CustodianId).OnDelete(DeleteBehavior.Restrict);
        transfer.HasOne(t => t.RetailAgent).WithMany().HasForeignKey(t => t.RetailAgentId).OnDelete(DeleteBehavior.Restrict);
        transfer.HasMany(t => t.Lines).WithOne().HasForeignKey(l => l.AgentTransferId).OnDelete(DeleteBehavior.Cascade);

        model.Entity<AgentTransferLine>().ToTable("agent_transfer_line", t =>
        {
            t.HasCheckConstraint("ck_agent_transfer_line_quantity", "quantity > 0");
            t.HasCheckConstraint(
                "ck_agent_transfer_line_serials",
                "(seq_from IS NULL AND seq_to IS NULL AND serial_from IS NULL AND serial_to IS NULL) OR " +
                "(seq_from IS NOT NULL AND seq_to IS NOT NULL AND serial_from IS NOT NULL AND serial_to IS NOT NULL AND quantity = (seq_to - seq_from + 1))");
        });

        var holding = model.Entity<SerialHolding>();
        holding.ToTable("serial_holding", t =>
        {
            t.HasCheckConstraint("ck_serial_holding_range", "seq_from <= seq_to");
            t.HasCheckConstraint(
                "ck_serial_holding_status",
                "(status = 'AVAILABLE' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, retail_agent_id, loss_report_id) = 0) OR " +
                "(status = 'WITH_AGENT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, loss_report_id) = 0 AND retail_agent_id IS NOT NULL) OR " +
                "(status = 'IN_TRANSIT' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id) = 1 AND num_nonnulls(temporary_declaration_id, retail_agent_id, loss_report_id) = 0) OR " +
                "(status = 'ISSUED' AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, loss_report_id) = 0 AND temporary_declaration_id IS NOT NULL) OR " +
                "(status IN ('LOST','DAMAGED') AND num_nonnulls(locked_by_allocation_id, locked_by_recall_id, temporary_declaration_id, retail_agent_id) = 0 AND loss_report_id IS NOT NULL)");
        });
        holding.HasOne<Allocation>()
            .WithMany()
            .HasForeignKey(h => h.LockedByAllocationId)
            .OnDelete(DeleteBehavior.Restrict);
        holding.HasOne<Recall>()
            .WithMany()
            .HasForeignKey(h => h.LockedByRecallId)
            .OnDelete(DeleteBehavior.Restrict);
        holding.HasOne<TemporaryDeclaration>()
            .WithMany()
            .HasForeignKey(h => h.TemporaryDeclarationId)
            .OnDelete(DeleteBehavior.Restrict);
        holding.HasOne<RetailAgent>()
            .WithMany()
            .HasForeignKey(h => h.RetailAgentId)
            .OnDelete(DeleteBehavior.Restrict);
        holding.HasOne<LossReport>()
            .WithMany()
            .HasForeignKey(h => h.LossReportId)
            .OnDelete(DeleteBehavior.Restrict);
        holding.HasIndex(h => new { h.TemplateId, h.CustodianId, h.Status, h.SeqFrom });
        holding.HasIndex(h => h.LockedByAllocationId);

        var balance = model.Entity<QuantityBalance>();
        balance.ToTable("quantity_balance", t =>
        {
            t.HasCheckConstraint("ck_quantity_balance_non_negative", "available_quantity >= 0 AND in_transit_quantity >= 0 AND issued_quantity >= 0 AND lost_quantity >= 0 AND damaged_quantity >= 0");
        });
        balance.HasKey(b => new { b.TemplateId, b.CustodianId }).HasName(QuantityBalanceKey);

        var agentBalance = model.Entity<AgentQuantityBalance>();
        agentBalance.ToTable("agent_quantity_balance", t =>
            t.HasCheckConstraint("ck_agent_quantity_balance_non_negative", "held_quantity >= 0"));
        agentBalance.HasKey(b => new { b.TemplateId, b.CustodianId, b.RetailAgentId }).HasName(AgentQuantityBalanceKey);
        agentBalance.HasOne<Custodian>().WithMany().HasForeignKey(b => b.CustodianId).OnDelete(DeleteBehavior.Restrict);
        agentBalance.HasOne<RetailAgent>().WithMany().HasForeignKey(b => b.RetailAgentId).OnDelete(DeleteBehavior.Restrict);

        holding.Property<uint>("RowVersion").IsRowVersion();
        recall.Property<uint>("RowVersion").IsRowVersion();
        balance.Property<uint>("RowVersion").IsRowVersion();
        agentBalance.Property<uint>("RowVersion").IsRowVersion();
        declaration.Property<uint>("RowVersion").IsRowVersion();
        lossReport.Property<uint>("RowVersion").IsRowVersion();

        foreach (var entity in model.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                if (property.Name == "RowVersion")
                {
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
