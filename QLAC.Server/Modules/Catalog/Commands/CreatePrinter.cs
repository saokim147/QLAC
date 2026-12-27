using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record WritePrinterRequest(
    string Name,
    string TaxCode,
    string? Address = null,
    string? BusinessLine = null)
{
    internal Printer ToPrinter() => new()
    {
        Name = Name.Trim(),
        TaxCode = TaxCode.Trim(),
        Address = string.IsNullOrWhiteSpace(Address) ? null : Address.Trim(),
        BusinessLine = string.IsNullOrWhiteSpace(BusinessLine) ? null : BusinessLine.Trim(),
        Status = "ACTIVE"
    };
}

public sealed class WritePrinterValidator : AbstractValidator<WritePrinterRequest>
{
    public WritePrinterValidator()
    {
        RuleFor(x => x.Name).NotEmpty();
        RuleFor(x => x.TaxCode).NotEmpty();
    }
}

public static class CreatePrinterHandler
{
    public static async Task<long> Handle(
        WritePrinterRequest command,
        CatalogDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        CatalogCommandRules.EnsureActorCanMutatePrinter(actorAccessor.Current);

        var printer = command.ToPrinter();
        db.Printers.Add(printer);
        await db.SaveChangesAsync(ct);
        return printer.Id;
    }
}
