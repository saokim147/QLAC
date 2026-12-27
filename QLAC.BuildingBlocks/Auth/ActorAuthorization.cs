using Microsoft.AspNetCore.Authorization;

namespace QLAC.BuildingBlocks.Auth;

public sealed record ActorRequirement(Func<ActorContext, bool> IsMetBy) : IAuthorizationRequirement;

public sealed class ActorRequirementHandler(IRoleMatrixSource roleMatrix) : AuthorizationHandler<ActorRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, ActorRequirement requirement)
    {
        if (requirement.IsMetBy(ActorContextFactory.FromPrincipal(context.User, roleMatrix.Current)))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}
