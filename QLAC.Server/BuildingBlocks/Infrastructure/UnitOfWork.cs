using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;

namespace QLAC.Server.BuildingBlocks.Infrastructure;

public class UnitOfWork : IUnitOfWork
{
    private readonly DbContext _context;
    private readonly IDomainEventsDispatcher _domainEventsDispatcher;

    public UnitOfWork(
        DbContext context,
        IDomainEventsDispatcher domainEventsDispatcher)
    {
        _context = context;
        _domainEventsDispatcher = domainEventsDispatcher;
    }

    public async Task<int> CommitAsync(
        Guid? internalCommandId = null,
        CancellationToken cancellationToken = default)
    {
        await _domainEventsDispatcher.DispatchEventsAsync(cancellationToken);

        return await _context.SaveChangesAsync(cancellationToken);
    }
}
