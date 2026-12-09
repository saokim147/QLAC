using System.Text.Json;
using QLAC.Server.BuildingBlocks.Application.Events;
using QLAC.Server.BuildingBlocks.Application.Outbox;
using QLAC.Server.BuildingBlocks.Domain;
using QLAC.Server.BuildingBlocks.Infrastructure;
using QLAC.Server.BuildingBlocks.Infrastructure.DomainEventsDispatching;
using Microsoft.Extensions.DependencyInjection;
using NUnit.Framework;

namespace QLAC.Server.Tests.BuildingBlocks.IntegrationTests;

[TestFixture]
public class DomainEventsDispatcherTests
{
    [Test]
    public async Task Nested_event_without_handlers_is_staged_in_the_raising_scope()
    {
        var names = new BiDictionary<string, Type>();
        names.Add("receipt-issued", typeof(DomainNotificationBase<ReceiptIssued>));
        var services = new ServiceCollection();
        services.AddScoped<PendingChanges>();
        services.AddScoped<IDomainEventsAccessor>(sp => sp.GetRequiredService<PendingChanges>());
        services.AddScoped<IOutbox>(sp => sp.GetRequiredService<PendingChanges>());
        services.AddSingleton<IDomainNotificationsMapper>(new DomainNotificationsMapper(names));
        services.AddScoped<IDomainEventsDispatcher, DomainEventsDispatcher>();
        var receipt = new ReceiptIssued();
        services.AddDomainEventHandler<PaymentRecorded>((sp, _, _) =>
        {
            sp.GetRequiredService<PendingChanges>().Events.Add(receipt);
            return Task.CompletedTask;
        });
        services.AddDomainEventNotification<ReceiptIssued>(e => new DomainNotificationBase<ReceiptIssued>(e, e.Id));

        using var provider = services.BuildServiceProvider(validateScopes: true);
        using var scope = provider.CreateScope();
        var pending = scope.ServiceProvider.GetRequiredService<PendingChanges>();
        pending.Events.Add(new PaymentRecorded());
        await scope.ServiceProvider.GetRequiredService<IDomainEventsDispatcher>().DispatchEventsAsync();

        var message = pending.Outbox.Single();
        Assert.That(message.Id, Is.EqualTo(receipt.Id));
        Assert.That(message.OccurredOn, Is.EqualTo(receipt.OccurredOn));
        Assert.That(message.Type, Is.EqualTo("receipt-issued"));
        using var payload = JsonDocument.Parse(message.Data);
        Assert.That(payload.RootElement.GetProperty("Id").GetGuid(), Is.EqualTo(receipt.Id));
        Assert.That(payload.RootElement.GetProperty("DomainEvent").GetProperty("ReceiptNumber").GetString(), Is.EqualTo("R-42"));
        Assert.That(pending.Events, Is.Empty);
    }

    private sealed class PaymentRecorded : DomainEventBase { }
    private sealed class ReceiptIssued : DomainEventBase
    {
        private string ReceiptNumber => "R-42";
    }

    private sealed class PendingChanges : IDomainEventsAccessor, IOutbox
    {
        public List<IDomainEvent> Events { get; } = [];
        public List<OutboxMessage> Outbox { get; } = [];
        public IReadOnlyCollection<IDomainEvent> GetAllDomainEvents() => Events.ToArray();
        public void ClearAllDomainEvents() => Events.Clear();
        public void Add(OutboxMessage message) => Outbox.Add(message);
        public Task Save() => throw new InvalidOperationException("Only the enclosing unit of work may save.");
    }
}
