namespace QLAC.Server.Modules.Catalog;

public static class TemplateImageFormat
{
    public const int MaxImageBytes = 5 * 1024 * 1024;

    private static ReadOnlySpan<byte> PngSignature => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    private static ReadOnlySpan<byte> JpegSignature => [0xFF, 0xD8, 0xFF];
    private static ReadOnlySpan<byte> RiffSignature => "RIFF"u8;
    private static ReadOnlySpan<byte> WebpSignature => "WEBP"u8;

    public static bool TryDetect(ReadOnlySpan<byte> bytes, out string contentType, out string extension)
    {
        if (bytes.Length >= PngSignature.Length && bytes[..PngSignature.Length].SequenceEqual(PngSignature))
        {
            contentType = "image/png";
            extension = ".png";
            return true;
        }

        if (bytes.Length >= JpegSignature.Length && bytes[..JpegSignature.Length].SequenceEqual(JpegSignature))
        {
            contentType = "image/jpeg";
            extension = ".jpg";
            return true;
        }

        if (bytes.Length >= 12 &&
            bytes[..4].SequenceEqual(RiffSignature) &&
            bytes.Slice(8, 4).SequenceEqual(WebpSignature))
        {
            contentType = "image/webp";
            extension = ".webp";
            return true;
        }

        contentType = string.Empty;
        extension = string.Empty;
        return false;
    }
}
