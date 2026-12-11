using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using QLAC.Server.BuildingBlocks.Domain;

namespace QLAC.Server.BuildingBlocks.Infrastructure;

public class TypedIdValueConverter<TTypedIdValue> : ValueConverter<TTypedIdValue, Guid>
    where TTypedIdValue : TypedIdValueBase
{
    public TypedIdValueConverter(ConverterMappingHints? mappingHints = null)
        : base(id => id.Value, value => Create(value), mappingHints)
    {
    }

    private static TTypedIdValue Create(Guid id) => (TTypedIdValue)Activator.CreateInstance(typeof(TTypedIdValue), id)!;
}
