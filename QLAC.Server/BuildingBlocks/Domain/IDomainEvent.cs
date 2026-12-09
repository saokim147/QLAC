namespace QLAC.Server.BuildingBlocks.Domain
{
    public interface IDomainEvent
    {
        Guid Id { get; }

        DateTime OccurredOn { get; }
    }
}