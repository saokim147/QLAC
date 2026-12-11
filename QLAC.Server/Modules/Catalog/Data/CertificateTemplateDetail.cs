namespace QLAC.Server.Modules.Catalog.Data;

public sealed class CertificateTemplateDetail
{
    public long TemplateId { get; set; }
    public required string TrackingMode { get; set; }
    public long? SerialSchemaId { get; set; }
    public int PlyCount { get; set; }
    public required string ContentMode { get; set; }
}
