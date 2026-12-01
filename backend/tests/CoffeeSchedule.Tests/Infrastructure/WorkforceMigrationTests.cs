using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace CoffeeSchedule.Tests.Infrastructure;

[Collection(nameof(PostgresFixture))]
public sealed class WorkforceMigrationTests(PostgresFixture postgres)
{
    [Fact]
    public async Task EachMigrationPreservesTheExistingScheduleAndDescribesItsPostgresSchema()
    {
        const string baseline = "20261201172955_AddShiftSwaps";
        var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(postgres.NewDatabaseConnectionString()).Options;
        await using var db = new AppDbContext(options);
        await db.Database.MigrateAsync(baseline);

        var shopId = Guid.NewGuid();
        var employeeId = Guid.NewGuid();
        var shiftId = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO coffee_shops ("Id", "Name", "Address", "TimeZoneId", "OpeningTime", "ClosingTime", "IsActive", "CreatedAtUtc")
            VALUES ({shopId}, 'Берег', 'Мира, 1', 'UTC', '08:00', '20:00', TRUE, now());
            INSERT INTO employees ("Id", "FullName", "Email", "Phone", "Position", "PrimaryCoffeeShopId", "IsActive", "CreatedAtUtc")
            VALUES ({employeeId}, 'Анна Петрова', 'anna@example.test', '+79990001111', 'Barista', {shopId}, TRUE, now());
            INSERT INTO shifts ("Id", "CoffeeShopId", "AssignedEmployeeId", "StartsAtUtc", "EndsAtUtc", "Status",
                                "RequiredPosition", "CreatedAtUtc", "PublishedAtUtc", "AssignmentVersion")
            VALUES ({shiftId}, {shopId}, {employeeId}, '2030-01-21 08:00+00', '2030-01-21 14:00+00', 'Published',
                    'Barista', now(), now(), 3);
            """);

        var assembly = db.GetService<IMigrationsAssembly>();
        string[] migrations =
        [
            "20261202010000_AddShiftAttendanceAndHistory",
            "20261202030000_AddEmployeeNotifications",
            "20261202040000_EmployeeDocuments"
        ];
        foreach (var id in migrations)
        {
            await db.Database.MigrateAsync(id);
            var target = assembly.CreateMigration(assembly.Migrations[id], db.Database.ProviderName!).TargetModel;
            var expected = target.GetEntityTypes().SelectMany(entity =>
            {
                var table = entity.GetTableName()!;
                return entity.GetProperties().Select(p => table + "." + p.GetColumnName());
            });
            var actual = await db.Database.SqlQueryRaw<string>("""
                SELECT table_name || '.' || column_name AS "Value" FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name <> '__EFMigrationsHistory'
                """).ToListAsync();
            Assert.Equal(expected.Order(), actual.Order());
        }

        await db.Database.MigrateAsync();
        Assert.False(db.Database.HasPendingModelChanges());
        var employee = await db.Employees.SingleAsync(e => e.Id == employeeId);
        Assert.Equal("Анна Петрова", employee.FullName);
        var shift = await db.Shifts.SingleAsync(s => s.Id == shiftId);
        Assert.Equal(ShiftStatus.Published, shift.Status);
        Assert.Equal(shopId, shift.CoffeeShopId);
        Assert.Equal(employeeId, shift.AssignedEmployeeId);
        Assert.Equal(3, shift.AssignmentVersion);
        Assert.Null(shift.ActualStartUtc);
        Assert.Null(shift.ActualEndUtc);
        Assert.Empty(await db.Notifications.ToListAsync());
    }
}
