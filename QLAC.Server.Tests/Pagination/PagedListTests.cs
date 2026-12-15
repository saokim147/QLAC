using QLAC.Server.BuildingBlocks.Pagination;
using Xunit;

namespace QLAC.Server.Tests.Pagination;

public class PagedListTests
{
    [Theory]
    [InlineData(null, null, 1, PagedQuery.DefaultPageSize)]
    [InlineData(2, 50, 2, 50)]
    [InlineData(0, 0, 1, 1)]
    [InlineData(-3, 5000, 1, PagedQuery.MaxPageSize)]
    public void Resolve_falls_back_to_the_first_page_and_clamps_the_page_size(int? page,
        int? pageSize,
        int expectedPage,
        int expectedPageSize)
    {
        Assert.Equal(new PagedQuery(expectedPage, expectedPageSize), PagedQuery.Resolve(page, pageSize));
    }

    [Fact]
    public void Empty_result_has_no_pages()
    {
        IPagedList<int> page = new PagedList<int>([], 1, 20, 0);

        Assert.Empty(page.Items);
        Assert.Equal((0, 0), (page.TotalCount, page.TotalPages));
        Assert.False(page.HasPreviousPage);
        Assert.False(page.HasNextPage);
    }

    [Fact]
    public void Full_page_in_the_middle_has_both_neighbours()
    {
        IPagedList<int> page = new PagedList<int>(Enumerable.Range(21, 20).ToArray(), 2, 20, 65);

        Assert.Equal(4, page.TotalPages);
        Assert.True(page.HasPreviousPage);
        Assert.True(page.HasNextPage);
    }

    [Fact]
    public void Partly_filled_last_page_has_no_next_page()
    {
        IPagedList<int> page = new PagedList<int>(Enumerable.Range(41, 5).ToArray(), 3, 20, 45);

        Assert.Equal(3, page.TotalPages);
        Assert.True(page.HasPreviousPage);
        Assert.False(page.HasNextPage);
    }

    [Fact]
    public void Page_past_the_end_is_empty_and_keeps_the_page_metadata()
    {
        IPagedList<int> page = new PagedList<int>([], 5, 20, 45);

        Assert.Empty(page.Items);
        Assert.Equal((5, 20, 45, 3), (page.Page, page.PageSize, page.TotalCount, page.TotalPages));
        Assert.True(page.HasPreviousPage);
        Assert.False(page.HasNextPage);
    }
}
