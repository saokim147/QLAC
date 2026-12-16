namespace QLAC.Server.Modules.Catalog.Data;

public sealed class PublicationTemplate
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public int Version { get; set; }
    public required string Name { get; set; }
    public required string ItemKind { get; set; }
    public string? LineOfBusiness { get; set; }
    public string? InsuredObject { get; set; }
    public long? InsuranceProductRef { get; set; }
    public string? PromulgationDecision { get; set; }
    public DateOnly? ApprovedAt { get; set; }
    public string? ApprovedBy { get; set; }
    public required string Status { get; set; }
    public required string OwnershipScope { get; set; }
    public long? OwnerUnitId { get; set; }
    public long? ReplacesTemplateId { get; set; }
    public long DistributionUnitId { get; set; }
    public long ManagementUnitId { get; set; }
    public CertificateTemplateDetail? CertificateDetail { get; set; }
    public List<PublicationTemplateImage> Images { get; set; } = [];
}
