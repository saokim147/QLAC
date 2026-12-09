namespace QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;

public static class DomainEventDispatchMiddleware
{
    public static Task AfterAsync(IDomainEventsDispatcher dispatcher, CancellationToken cancellationToken) =>
        dispatcher.DispatchEventsAsync(cancellationToken);
}
