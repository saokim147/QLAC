using System.Globalization;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog;

public static class SerialNumberCodec
{
    public static bool Matches(string? serial, SerialSchema schema) =>
        TryParseSequence(serial, schema, out _);

    public static bool TryParseSequence(string? serial, SerialSchema schema, out long sequence)
    {
        ArgumentNullException.ThrowIfNull(schema);
        sequence = 0;

        var prefix = schema.Prefix ?? "";
        var suffix = schema.Suffix ?? "";
        if (serial is null ||
            schema.SequenceLength is <= 0 or > 18 ||
            serial.Length - prefix.Length - suffix.Length != schema.SequenceLength ||
            !serial.StartsWith(prefix, StringComparison.Ordinal) ||
            !serial.EndsWith(suffix, StringComparison.Ordinal))
        {
            return false;
        }

        var digits = serial.AsSpan(prefix.Length, schema.SequenceLength);
        if (digits.ContainsAnyExceptInRange('0', '9'))
        {
            return false;
        }

        return long.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out sequence);
    }

    public static string Format(long sequence, SerialSchema schema)
    {
        ArgumentNullException.ThrowIfNull(schema);
        if (sequence < 0 || schema.SequenceLength is <= 0 or > 18)
        {
            throw new ArgumentOutOfRangeException(nameof(sequence), "Sequence cannot be formatted with the given serial schema.");
        }

        var digits = sequence.ToString(CultureInfo.InvariantCulture);
        if (digits.Length > schema.SequenceLength)
        {
            throw new ArgumentOutOfRangeException(nameof(sequence), "Sequence exceeds the serial schema width.");
        }

        return string.Concat(schema.Prefix ?? "", digits.PadLeft(schema.SequenceLength, '0'), schema.Suffix ?? "");
    }
}
