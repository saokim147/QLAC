using System.Reflection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace QLAC.Server.BuildingBlocks.Endpoint;

public static class EndpointExtensions
{
    public static IServiceCollection AddEndpoints(this IServiceCollection services, 
        Assembly assembly)
    {
        foreach (var type in assembly.DefinedTypes)
        {
            if (!type.IsAbstract && !type.ContainsGenericParameters && type.IsAssignableTo(typeof(IEndpoint)))
                services.TryAddEnumerable(ServiceDescriptor.Transient(typeof(IEndpoint), type));
        }

        return services;
    }

    public static WebApplication MapEndpoints(this WebApplication app, RouteGroupBuilder? routeGroupBuilder = null)
    {
        IEndpointRouteBuilder routes = routeGroupBuilder is null ? app : routeGroupBuilder;
        foreach (var endpoint in app.Services.GetServices<IEndpoint>())
            endpoint.MapEndpoint(routes);

        return app;
    }
}
