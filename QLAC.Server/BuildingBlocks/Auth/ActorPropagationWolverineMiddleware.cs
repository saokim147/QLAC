using System.Globalization;
using Wolverine;

namespace QLAC.Server.BuildingBlocks.Auth;

/// <summary>
/// Propagates <see cref="ActorContext"/> across Wolverine <see cref="IMessageBus"/> invocations
/// and queued integration events without coupling handlers to <see cref="HttpContext"/>.
/// </summary>
public sealed class ActorPropagationWolverineMiddleware
{
    private const string HeaderUserId = "x-qlac-actor-sub";
    private const string HeaderUsername = "x-qlac-actor-username";
    private const string HeaderRoles = "x-qlac-actor-roles";
    private const string HeaderCustodians = "x-qlac-actor-custodians";
    private const string HeaderPrimaryCustodian = "x-qlac-actor-primary-custodian";
    private const string HeaderIsSystem = "x-qlac-actor-system";

    public static void Before(Envelope envelope, ICurrentActorAccessor actorAccessor)
    {
        var actor = actorAccessor.Current;
        if (actor.IsAuthenticated)
        {
            StampHeaders(envelope, actor);
            return;
        }

        if (TryReadFromHeaders(envelope, out var restored))
        {
            actorAccessor.Current = restored;
        }
    }

    private static void StampHeaders(Envelope envelope, ActorContext actor)
    {
        if (!string.IsNullOrWhiteSpace(actor.UserId))
            envelope.Headers[HeaderUserId] = actor.UserId;
        if (!string.IsNullOrWhiteSpace(actor.Username))
            envelope.Headers[HeaderUsername] = actor.Username;
        if (actor.Roles.Count > 0)
            envelope.Headers[HeaderRoles] = string.Join(',', actor.Roles);
        if (actor.AllowedCustodianIds.Count > 0)
            envelope.Headers[HeaderCustodians] = string.Join(',', actor.AllowedCustodianIds);
        if (actor.PrimaryCustodianId is { } primary)
            envelope.Headers[HeaderPrimaryCustodian] = primary.ToString(CultureInfo.InvariantCulture);
        if (actor.IsSystemActor)
            envelope.Headers[HeaderIsSystem] = "true";
    }

    private static bool TryReadFromHeaders(Envelope envelope, out ActorContext actor)
    {
        actor = ActorContext.Anonymous;
        if (envelope.Headers.TryGetValue(HeaderIsSystem, out var isSys) && isSys == "true")
        {
            actor = ActorContext.System;
            return true;
        }

        if (!envelope.Headers.TryGetValue(HeaderUsername, out var username) || string.IsNullOrWhiteSpace(username))
        {
            return false;
        }

        envelope.Headers.TryGetValue(HeaderUserId, out var userId);
        var roles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (envelope.Headers.TryGetValue(HeaderRoles, out var rolesRaw) && !string.IsNullOrWhiteSpace(rolesRaw))
        {
            foreach (var role in rolesRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                roles.Add(role);
            }
        }

        var custodians = new HashSet<long>();
        if (envelope.Headers.TryGetValue(HeaderCustodians, out var custRaw) && !string.IsNullOrWhiteSpace(custRaw))
        {
            foreach (var part in custRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (long.TryParse(part, NumberStyles.Integer, CultureInfo.InvariantCulture, out var id))
                {
                    custodians.Add(id);
                }
            }
        }

        long? primary = null;
        if (envelope.Headers.TryGetValue(HeaderPrimaryCustodian, out var primaryRaw) &&
            long.TryParse(primaryRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedPrimary))
        {
            primary = parsedPrimary;
        }

        actor = new ActorContext(
            IsAuthenticated: true,
            UserId: userId,
            Username: username,
            DisplayName: username,
            Email: null,
            Roles: roles,
            PrimaryCustodianId: primary,
            AllowedCustodianIds: custodians);
        return true;
    }
}
