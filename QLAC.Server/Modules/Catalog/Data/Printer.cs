namespace QLAC.Server.Modules.Catalog.Data;

public sealed class Printer
{
    public long Id { get; set; }
    public required string Name { get; set; }
    public required string TaxCode { get; set; }
    public string? Address { get; set; }
    public string? BusinessLine { get; set; }
    public string Status { get; set; } = "ACTIVE";
}
