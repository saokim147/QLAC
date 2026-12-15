using Microsoft.EntityFrameworkCore;

namespace QLAC.Server.BuildingBlocks.Pagination;

public static class PagedListExtensions
{
    /// <summary>
    /// Counts <paramref name="source"/>, then returns page <see cref="PagedQuery.Page"/> of it: two queries.
    /// The source must be ordered, otherwise the page content is undefined.
    /// </summary>
    public static async Task<PagedList<T>> ToPagedListAsync<T>(this IQueryable<T> source,
        PagedQuery query,
        CancellationToken ct = default)
    {
        var totalCount = await source.LongCountAsync(ct);

        List<T> items = totalCount == 0
            ? []
            : await source.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize).ToListAsync(ct);

        return new PagedList<T>(items, query.Page, query.PageSize, totalCount);
    }
}
