internal static class RedisPersistence
{
    public static IResourceBuilder<RedisResource> WithAppendOnlyFile(this IResourceBuilder<RedisResource> redis) =>
        redis.WithArgs(context =>
        {
            var command = context.Args.Count - 1;
            context.Args[command] = $"{context.Args[command]} --appendonly yes --appendfsync everysec";
        });
}
