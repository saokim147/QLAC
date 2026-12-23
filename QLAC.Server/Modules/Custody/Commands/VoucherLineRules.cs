using FluentValidation;
using FluentValidation.Results;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Checks on voucher lines that need the catalog's rules but not the stock itself.</summary>
internal static class VoucherLineRules
{
    public static bool IsSerialized(PublicationTemplate template) =>
        template.CertificateDetail?.TrackingMode == "SERIALIZED";

    public static (long SeqFrom, long SeqTo, int Count) ParseValidatedRange(
        string? serialFrom,
        string? serialTo,
        int quantity,
        SerialSchema schema,
        string fieldPrefix = "")
    {
        if (!SerialNumberCodec.TryParseSequence(serialFrom, schema, out var seqFrom) ||
            !SerialNumberCodec.TryParseSequence(serialTo, schema, out var seqTo) ||
            seqFrom > seqTo)
        {
            throw Invalid($"{fieldPrefix}SerialFrom", "Provide an ordered serial range matching the template's serial schema.");
        }

        var countLong = seqTo - seqFrom + 1;
        if (countLong > int.MaxValue || countLong < quantity || countLong % quantity != 0)
        {
            throw Invalid($"{fieldPrefix}Quantity", "Serial range count must be a positive multiple of quantity.");
        }

        return (seqFrom, seqTo, (int)countLong);
    }

    public static void EnsureNoInternalSerialOverlaps(
        IEnumerable<(long TemplateId, long SeqFrom, long SeqTo)> ranges,
        string conflictMessage)
    {
        foreach (var group in ranges.GroupBy(r => r.TemplateId))
        {
            var ordered = group.OrderBy(r => r.SeqFrom).ToArray();
            for (var i = 1; i < ordered.Length; i++)
            {
                if (ordered[i - 1].SeqTo >= ordered[i].SeqFrom)
                {
                    throw new CustodyConflictException(conflictMessage);
                }
            }
        }
    }

    public static ValidationException Invalid(string field, string message) =>
        new([new ValidationFailure(field, message)]);
}
