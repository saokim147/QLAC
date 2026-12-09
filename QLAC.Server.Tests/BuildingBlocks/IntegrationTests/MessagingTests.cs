using QLAC.Server.BuildingBlocks.Application;
using QLAC.Server.BuildingBlocks.Infrastructure;
using QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;
using QLAC.Server.BuildingBlocks.Infrastructure.EventBus;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using NUnit.Framework;
using Wolverine;

namespace QLAC.Server.Tests.BuildingBlocks.IntegrationTests;

[TestFixture]
public class MessagingTests
{
    private IHost _host = null!;
    private IServiceScope _scope = null!;
    private readonly Ledger _ledger = new();
    private IMessageBus Bus => _scope.ServiceProvider.GetRequiredService<IMessageBus>();

    [OneTimeSetUp]
    public async Task Start()
    {
        _host = Host.CreateDefaultBuilder().ConfigureServices(services =>
        {
            services.AddSingleton(_ledger);
            services.AddScoped<IUnitOfWork, LedgerTransaction>();
        }).UseWolverine(options =>
        {
            options.ApplicationAssembly = typeof(MessagingTests).Assembly;
            options.UseDomainEventDispatching();
        }).Build();
        await _host.StartAsync();
        _scope = _host.Services.CreateScope();
    }

    [OneTimeTearDown]
    public async Task Stop()
    {
        _scope?.Dispose();
        await _host.StopAsync();
        _host.Dispose();
    }

    [Test]
    public async Task Only_successful_commands_commit()
    {
        await Bus.InvokeAsync(new Deposit(15));
        Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => Bus.InvokeAsync(new Deposit(-1)));
        Assert.That(await Bus.InvokeAsync<Balance>(new ReadBalance()), Is.EqualTo(new Balance(15)));
        Assert.That(_ledger.CommitCount, Is.EqualTo(1));
    }

    [Test]
    public async Task Published_integration_event_reaches_its_local_subscriber()
    {
        var payment = new PaymentReceived(Guid.NewGuid(), DateTime.UtcNow);
        await Bus.PublishAsync(payment);
        Assert.That(await _ledger.Receipt.Task.WaitAsync(TimeSpan.FromSeconds(5)), Is.EqualTo(payment.Id));
    }
}

public record Deposit(int Amount) : ICommand;
public record ReadBalance;
public record Balance(int Amount);
public class PaymentReceived(Guid id, DateTime occurredOn) : IntegrationEvent(id, occurredOn);

public class Ledger
{
    public int Balance { get; set; }
    public int CommitCount { get; set; }
    public TaskCompletionSource<Guid> Receipt { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
}

public class LedgerTransaction(Ledger ledger) : IUnitOfWork
{
    public int Deposit { get; set; }

    public Task<int> CommitAsync(Guid? internalCommandId = null, CancellationToken cancellationToken = default)
    {
        ledger.Balance += Deposit;
        ledger.CommitCount++;
        return Task.FromResult(1);
    }
}

public static class LedgerHandler
{
    public static void Handle(Deposit command, IUnitOfWork transaction)
    {
        ((LedgerTransaction)transaction).Deposit = command.Amount;
        ArgumentOutOfRangeException.ThrowIfNegative(command.Amount);
    }

    public static Balance Handle(ReadBalance query, Ledger ledger) => new(ledger.Balance);

    public static void Handle(PaymentReceived payment, Ledger ledger) => ledger.Receipt.SetResult(payment.Id);
}
