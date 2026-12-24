using Microsoft.EntityFrameworkCore.Diagnostics;

namespace QLAC.Server.Tests;

internal sealed class SaveRaceInterceptor : SaveChangesInterceptor
{
    private Func<Task>? _competitor;

    public void RunBeforeNextSave(Func<Task> competitor) => _competitor = competitor;

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        if (Interlocked.Exchange(ref _competitor, null) is { } competitor)
        {
            await competitor();
        }

        return result;
    }
}
