namespace QLAC.Server.Modules.Catalog.Data;

public sealed class SerialSchema
{
    public long Id { get; set; }
    public required string Kind { get; set; }
    public string? Prefix { get; set; }
    public string? Suffix { get; set; }
    public int SequenceLength { get; set; }
    public string? BarcodeType { get; set; }
    public bool HasVoluntarySerial { get; set; }
    public string? VoluntaryPrefix { get; set; }
}
