namespace QLAC.Server.Modules.Custody.Data;

public sealed class VoucherCodeCounter
{
    public required string Prefix { get; set; }
    public int Year { get; set; }
    public int LastNumber { get; set; }
}
