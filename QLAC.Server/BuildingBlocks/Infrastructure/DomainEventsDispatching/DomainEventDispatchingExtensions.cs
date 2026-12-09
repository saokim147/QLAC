using QLAC.Server.BuildingBlocks.Application;
using QLAC.Server.BuildingBlocks.Application.Events;
using QLAC.Server.BuildingBlocks.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wolverine;

namespace QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;

internal delegate Task ScopedDomainEventHandler(IServiceProvider services, IDomainEvent domainEvent, CancellationToken cancellationToken);
internal delegate IDomainEventNotification<IDomainEvent> DomainEventNotificationFactory(IDomainEvent domainEvent);

public static class DomainEventDispatchingExtensions
{
    public static void UseDomainEventDispatching(this WolverineOptions options)
    {

        options.CodeGeneration.AlwaysUseServiceLocationFor<DbContext>();
        options.CodeGeneration.AlwaysUseServiceLocationFor<IUnitOfWork>();
        options.CodeGeneration.AlwaysUseServiceLocationFor<IDomainEventsDispatcher>();

        options.Policies.AddMiddleware(typeof(UnitOfWorkMiddleware),
            chain => typeof(ICommand).IsAssignableFrom(chain.MessageType));
        options.Policies.AddMiddleware(typeof(DomainEventDispatchMiddleware),
            chain => typeof(IDomainEvent).IsAssignableFrom(chain.MessageType) ||
                     typeof(IDomainEventNotification).IsAssignableFrom(chain.MessageType));
    }

    public static IServiceCollection AddDomainEventHandler<TEvent>(this IServiceCollection services,
        Func<IServiceProvider, TEvent, CancellationToken, Task> handle) where TEvent : class, IDomainEvent =>
        services.AddKeyedSingleton<ScopedDomainEventHandler>(typeof(TEvent),
            (scope, domainEvent, cancellationToken) => handle(scope, (TEvent)domainEvent, cancellationToken));


    public static IServiceCollection AddDomainEventNotification<TEvent>(this IServiceCollection services,
        Func<TEvent, IDomainEventNotification<TEvent>> create) where TEvent : class, IDomainEvent =>
        services.AddKeyedSingleton<DomainEventNotificationFactory>(typeof(TEvent),
            domainEvent => create((TEvent)domainEvent));
}
