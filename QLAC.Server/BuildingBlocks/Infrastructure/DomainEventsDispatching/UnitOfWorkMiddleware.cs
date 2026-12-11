namespace QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;

public static class UnitOfWorkMiddleware
{
    public static Task AfterAsync(IUnitOfWork unitOfWork, CancellationToken cancellationToken) =>
        unitOfWork.CommitAsync(null, cancellationToken);
}
