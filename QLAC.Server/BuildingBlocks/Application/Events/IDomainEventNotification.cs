namespace QLAC.Server.BuildingBlocks.Application.Events;

public interface IDomainEventNotification<out TEventType> : IDomainEventNotification
{
    TEventType DomainEvent { get; }
}

public interface IDomainEventNotification
{
    Guid Id { get; }
}
