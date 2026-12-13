using System;
using System.Threading.Tasks;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using Xunit;

namespace QLAC.Server.Tests;

/// <summary>
/// Self-reentrant Testcontainers runner: on the host, a test re-runs itself inside a
/// <c>dotnet/sdk</c> container (one container shared by the whole test process) and returns;
/// inside the container it runs for real, so no SQLite files touch the host filesystem.
/// </summary>
internal static class ContainerTestRunner
{
    private const string ScenarioVariable = "QLAC_CONTAINER_SCENARIO";
    private const string InsideContainer = "inside";

    private static readonly Lazy<Task<IContainer>> SharedContainer = new(StartContainerAsync);

    /// <returns>True when the test was executed in the container (caller must return); false when already inside it.</returns>
    public static async Task<bool> TryRunInContainerAsync(Type testClass, string testMethod)
    {
        if (Environment.GetEnvironmentVariable(ScenarioVariable) == InsideContainer)
        {
            return false;
        }

        var container = await SharedContainer.Value;
        var run = await container.ExecAsync(["dotnet", "vstest", "/tests/QLAC.Server.Tests.dll",
            $"--Tests:{testClass.FullName}.{testMethod}",
            "--", "RunConfiguration.TreatNoTestsAsError=true"]);
        Assert.True(run.ExitCode == 0, run.Stdout + run.Stderr);
        return true;
    }

    private static async Task<IContainer> StartContainerAsync()
    {
        var container = new ContainerBuilder("mcr.microsoft.com/dotnet/sdk:10.0.300")
            .WithResourceMapping(DirectoryPath.Of(AppContext.BaseDirectory), DirectoryPath.Of("/tests/"))
            .WithEnvironment(ScenarioVariable, InsideContainer)
            .WithCommand("sleep", "infinity")
            .Build();
        await container.StartAsync();
        return container;
    }
}
