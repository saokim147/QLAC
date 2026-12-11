using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using QLAC.Server.BuildingBlocks.Application.Events;
using QLAC.Server.BuildingBlocks.Application.Outbox;
using QLAC.Server.BuildingBlocks.Domain;
using QLAC.Server.BuildingBlocks.Infrastructure.Serialization;

namespace QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;

public class DomainEventsDispatcher(
    IServiceProvider services,
    IOutbox outbox,
    IDomainEventsAccessor domainEventsAccessor,
    IDomainNotificationsMapper domainNotificationsMapper) : IDomainEventsDispatcher
{
    public async Task DispatchEventsAsync(CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var domainEvents = domainEventsAccessor.GetAllDomainEvents();
        if (domainEvents.Count == 0) return;

        List<IDomainEventNotification<IDomainEvent>>? notifications = null;
        foreach (var domainEvent in domainEvents)
        {
            var create = services.GetKeyedService<DomainEventNotificationFactory>(domainEvent.GetType());
            if (create != null)
            {
                (notifications ??= []).Add(create(domainEvent));
            }
        }

        // Detach this batch before handling it: callbacks may raise additional events.
        domainEventsAccessor.ClearAllDomainEvents();
        foreach (var domainEvent in domainEvents)
        {
            foreach (var handle in services.GetKeyedServices<ScopedDomainEventHandler>(domainEvent.GetType()))
            {
                cancellationToken.ThrowIfCancellationRequested();
                await handle(services, domainEvent, cancellationToken);
                await DispatchEventsAsync(cancellationToken);
            }
        }

        if (notifications == null) return;
        foreach (var notification in notifications)
        {
            cancellationToken.ThrowIfCancellationRequested();
            outbox.Add(new OutboxMessage(
                notification.Id,
                notification.DomainEvent.OccurredOn,
                domainNotificationsMapper.GetName(notification.GetType())
                    ?? throw new InvalidOperationException($"No notification name registered for {notification.GetType()}."),
                JsonSerializer.Serialize(notification, notification.GetType(), OutboxJson.Options)));
        }
    }
}
