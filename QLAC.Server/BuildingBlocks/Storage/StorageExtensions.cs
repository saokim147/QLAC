namespace QLAC.Server.BuildingBlocks.Storage;

public static class StorageExtensions
{
    public static IServiceCollection AddObjectStorage(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<StorageOptions>(configuration.GetSection(StorageOptions.SectionName));
        services.AddSingleton<IObjectStorage, S3ObjectStorage>();
        return services;
    }
}
