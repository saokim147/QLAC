using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using QLAC.Server.Modules.Custody.Data;
using Xunit;

namespace QLAC.Server.Tests.Custody;

public class CustodianMigrationTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Removing_the_sales_officer_keeps_the_unit_only_while_data_refers_to_it(bool referenced)
    {
        await using var database = await host.CreateDatabaseAsync();
        await using (var db = database.CreateCustodyContext())
        {
            await db.GetService<IMigrator>().MigrateAsync("20261226165159_AddAgentTransfer");
            Assert.True(await db.Set<Custodian>().AnyAsync(c => c.Id == 201));
            if (referenced)
            {
                db.Add(new RetailAgent { Code = "DL-201", Name = "An", ManagingCustodianId = 201, RecordedBy = "test" });
                await db.SaveChangesAsync();
            }

            await db.Database.MigrateAsync();
        }

        await using var reader = database.CreateCustodyContext();
        Assert.Equal(referenced, await reader.Set<Custodian>().AnyAsync(c => c.Id == 201));
    }
}
