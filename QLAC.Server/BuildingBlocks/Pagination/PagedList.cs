namespace QLAC.Server.BuildingBlocks.Pagination;

/// <summary>
/// One page of a paged result. <see cref="Page"/> is 1-based and <see cref="PageSize"/> is at least 1.
/// </summary>
public interface IPagedList<out T>
{
    IReadOnlyList<T> Items { get; }
    int Page { get; }
    int PageSize { get; }
    long TotalCount { get; }
    int TotalPages { get; }
    bool HasPreviousPage { get; }
    bool HasNextPage { get; }
}

public sealed record PagedList<T>(IReadOnlyList<T> Items, int Page, int PageSize, long TotalCount) : IPagedList<T>
{
    public int TotalPages => (int)Math.Ceiling(TotalCount / (double)PageSize);
    public bool HasPreviousPage => Page > 1;
    public bool HasNextPage => Page < TotalPages;
}

/// <summary>
/// The paging part of a list request. Create it from raw query-string values with <see cref="Resolve"/>:
/// the page is 1-based and the page size is clamped to [1, <see cref="MaxPageSize"/>].
/// </summary>
public sealed record PagedQuery(int Page, int PageSize)
{
    public const int DefaultPageSize = 20;
    public const int MaxPageSize = 100;

    public static PagedQuery Resolve(int? page, int? pageSize) =>
        new(Math.Max(page ?? 1, 1), Math.Clamp(pageSize ?? DefaultPageSize, 1, MaxPageSize));
}
