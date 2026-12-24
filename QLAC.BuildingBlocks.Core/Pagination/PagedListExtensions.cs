using Microsoft.EntityFrameworkCore;

namespace QLAC.BuildingBlocks.Pagination;

public static class PagedListExtensions
{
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
