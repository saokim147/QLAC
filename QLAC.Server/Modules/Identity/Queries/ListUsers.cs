using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Identity.KeycloakAdmin;
using QLAC.Server.Modules.Identity.Models;

namespace QLAC.Server.Modules.Identity.Queries;

public sealed record ListUsers(
    string? Search = null,
    string? Role = null,
    bool? Enabled = null,
    int? Page = null,
    int? PageSize = null);

public sealed class ListUsersValidator : AbstractValidator<ListUsers>
{
    public ListUsersValidator(IRoleMatrixSource roleMatrix)
    {
        RuleFor(x => x.Role)
            .Must(role => role is null || roleMatrix.Current.IsKnownRole(role))
            .WithMessage(_ => $"Role must be one of: {string.Join(", ", roleMatrix.Current.AllRoles)}.");
    }
}

public static class ListUsersHandler
{
    internal const int MaxRoleMembers = 1000;

    public static async Task<PagedList<UserSummary>> Handle(
        ListUsers query,
        KeycloakAdminClient keycloak,
        IRoleMatrixSource roleMatrix,
        CancellationToken ct)
    {
        var matrix = roleMatrix.Current;
        var paging = PagedQuery.Resolve(query.Page, query.PageSize);
        var first = (paging.Page - 1) * paging.PageSize;

        var membership = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        foreach (var role in matrix.AllRoles)
        {
            var members = await keycloak.GetRoleMembersAsync(role, 0, MaxRoleMembers, ct);
            membership[role] = members.Select(m => m.Id).ToHashSet(StringComparer.Ordinal);
        }

        IReadOnlyList<KeycloakUser> users;
        long total;
        if (query.Role is { } roleFilter)
        {
            var matches = (await keycloak.GetRoleMembersAsync(roleFilter.ToLowerInvariant(), 0, MaxRoleMembers, ct))
                .Where(u => query.Enabled is not { } enabled || u.Enabled == enabled)
                .Where(u => MatchesSearch(u, query.Search))
                .OrderBy(u => u.Username, StringComparer.OrdinalIgnoreCase)
                .ToList();
            total = matches.Count;
            users = [.. matches.Skip(first).Take(paging.PageSize)];
        }
        else
        {
            users = await keycloak.SearchUsersAsync(query.Search, query.Enabled, first, paging.PageSize, ct);
            total = await keycloak.CountUsersAsync(query.Search, query.Enabled, ct);
        }

        var items = users
            .Select(u => ToSummary(u, matrix.AllRoles.Where(r => membership[r].Contains(u.Id)).ToList(), matrix))
            .ToList();
        return new PagedList<UserSummary>(items, paging.Page, paging.PageSize, total);
    }

    internal static UserSummary ToSummary(KeycloakUser user, IReadOnlyList<string> roles, RoleMatrix matrix)
    {
        var actor = UserActorProjection.ToActor(user, roles, matrix);
        return new UserSummary(
            user.Id,
            user.Username,
            user.FirstName,
            user.LastName,
            user.Email,
            user.Enabled,
            roles,
            actor.PrimaryCustodianId,
            actor.IsOnboarded);
    }

    private static bool MatchesSearch(KeycloakUser user, string? search)
    {
        if (string.IsNullOrWhiteSpace(search))
        {
            return true;
        }

        var term = search.Trim();
        return Contains(user.Username) || Contains(user.Email) || Contains(user.FirstName) || Contains(user.LastName);

        bool Contains(string? value) => value?.Contains(term, StringComparison.OrdinalIgnoreCase) == true;
    }
}
