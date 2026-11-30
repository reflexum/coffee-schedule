using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CoffeeSchedule.Infrastructure.Persistence.Migrations;

public partial class PreventOverlappingEmployeeShifts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("CREATE EXTENSION IF NOT EXISTS btree_gist");
        migrationBuilder.Sql("""
            ALTER TABLE shifts ADD CONSTRAINT ex_shifts_employee_overlap
            EXCLUDE USING gist (
                "AssignedEmployeeId" WITH =,
                tstzrange("StartsAtUtc", "EndsAtUtc", '[)') WITH &&
            ) WHERE ("AssignedEmployeeId" IS NOT NULL AND "Status" <> 'Cancelled')
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("ALTER TABLE shifts DROP CONSTRAINT ex_shifts_employee_overlap");
    }
}
