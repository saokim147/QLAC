using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record UpdatePrinter(long Id, WritePrinterRequest Printer);

public sealed class UpdatePrinterValidator : AbstractValidator<UpdatePrinter>
{
    public UpdatePrinterValidator() => RuleFor(x => x.Printer).SetValidator(new WritePrinterValidator());
}

public static class UpdatePrinterHandler
{
    public static async Task<bool> Handle(
        UpdatePrinter command,
        CatalogDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        CatalogCommandRules.EnsureActorCanMutatePrinter(actorAccessor.Current);

        var printer = await db.Printers.FindAsync([command.Id], ct);
        if (printer is null)
        {
            return false;
        }

        if (printer.Status == "RETIRED")
        {
            throw new CatalogConflictException("A retired printer cannot be updated.");
        }

        var replacement = command.Printer.ToPrinter();
        replacement.Id = command.Id;
        replacement.Status = printer.Status;
        db.Entry(printer).CurrentValues.SetValues(replacement);
        await db.SaveChangesAsync(ct);
        return true;
    }
}
