using System.Text.Json.Serialization;

namespace QLAC.Server.Modules.Catalog.Data;

public sealed class PublicationTemplateImage
{
    public long Id { get; set; }
    public long TemplateId { get; set; }
    public required string Kind { get; set; }
    public int? PlyNumber { get; set; }
    public string? Caption { get; set; }

    [JsonIgnore]
    public string StorageKey { get; set; } = string.Empty;

    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long ByteSize { get; set; }
    public required string Sha256Hash { get; set; }
    public int SortOrder { get; set; }
    public DateTimeOffset UploadedAt { get; set; }
}
