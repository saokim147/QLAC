using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace QLAC.Server.BuildingBlocks.Infrastructure.Serialization;

internal static class OutboxJson
{
    internal static readonly JsonSerializerOptions Options = new()
    {
        TypeInfoResolver = new DefaultJsonTypeInfoResolver { Modifiers = { IncludeNonPublicGetters } }
    };

    private static void IncludeNonPublicGetters(JsonTypeInfo type)
    {
        if (type.Kind != JsonTypeInfoKind.Object) return;

        foreach (var property in type.Type.GetProperties(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic))
        {
            if (property.GetMethod is not { IsPublic: false } || property.GetIndexParameters().Length != 0) continue;

            var metadata = type.Properties.FirstOrDefault(p => Equals(p.AttributeProvider, property));
            if (metadata == null)
            {
                metadata = type.CreateJsonPropertyInfo(property.PropertyType, property.Name);
                type.Properties.Add(metadata);
            }
            metadata.Get = property.GetValue;
        }
    }
}
