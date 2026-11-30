using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CoffeeSchedule.Tests.Infrastructure;

[Collection(nameof(PostgresFixture))]
public class EmployeeAvatarMigrationTests(PostgresFixture postgres)
{
    [Fact]
    public async Task ExistingEmployeesKeepTheirProfileAndStartWithoutAPhoto()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(postgres.NewDatabaseConnectionString()).Options;
        await using var db = new AppDbContext(options);
        await db.Database.MigrateAsync("20261130000000_PreventOverlappingEmployeeShifts");
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO employees ("Id", "FullName", "Email", "Phone", "Position", "IsActive", "CreatedAtUtc", "PasswordHash")
            VALUES ({id}, 'Мария Иванова', 'maria@example.test', '+79990001111', 'Barista', TRUE, now(), 'existing-hash')
            """);

        await db.Database.MigrateAsync();

        var employee = await db.Employees.SingleAsync(e => e.Id == id);
        Assert.Equal("Мария Иванова", employee.FullName);
        Assert.Equal("existing-hash", employee.PasswordHash);
        Assert.Null(employee.AvatarJpeg);
    }
}
