using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QLAC.Server.Modules.Custody.Data.Migrations
{
    public partial class RemoveSalesOfficerCustodian : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DELETE FROM custodian
                WHERE id = 201 AND id NOT IN (
                    SELECT receiving_custodian_id FROM stock_receipt
                    UNION SELECT from_custodian_id FROM allocation
                    UNION SELECT to_custodian_id FROM allocation
                    UNION SELECT previous_to_custodian_id FROM allocation_adjustment
                    UNION SELECT requesting_custodian_id FROM allocation_request
                    UNION SELECT superior_custodian_id FROM allocation_request
                    UNION SELECT superior_custodian_id FROM recall
                    UNION SELECT subordinate_custodian_id FROM recall
                    UNION SELECT holder_custodian_id FROM temporary_declaration
                    UNION SELECT declaring_custodian_id FROM temporary_declaration
                    UNION SELECT managing_custodian_id FROM retail_agent
                    UNION SELECT custodian_id FROM agent_transfer
                    UNION SELECT custodian_id FROM agent_quantity_balance
                    UNION SELECT custodian_id FROM serial_holding
                    UNION SELECT custodian_id FROM quantity_balance);
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("INSERT INTO custodian (id, parent_id) VALUES (201, 101) ON CONFLICT (id) DO NOTHING;");
        }
    }
}
