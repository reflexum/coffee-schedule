using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CoffeeSchedule.Tests.Infrastructure;

[Collection(nameof(PostgresFixture))]
public sealed class ShiftAuditRetryTests(PostgresFixture postgres)
{
    [Fact]
    public async Task RetryingRejectedShiftWithDifferentTimesOnlyLogsCommittedValues()
    {
        await using var application = new ApiTestWebApplicationFactory(postgres);
        await using var scope = application.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var shop = CoffeeShop.Create("Угол", "Мира, 2", "UTC", new(8, 0), new(20, 0));
        var employee = Employee.Create("Анна Петрова", "anna@example.test", "+79999999101", Position.Barista, shop.Id);
        var start = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        var first = Shift.Create(shop.Id, start, start.AddHours(4), Position.Barista, employee.Id);
        db.AddRange(shop, employee, first);
        db.SaveChanges();
        var next = Shift.Create(shop.Id, start, start.AddHours(2), Position.Barista, employee.Id);
        db.Add(next);
        await Assert.ThrowsAsync<ConflictException>(() => db.SaveChangesAsync());
        Assert.False(await db.ShiftChangeLogs.AnyAsync(e => e.ShiftId == next.Id));
        next.UpdateSchedule(first.EndsAtUtc, first.EndsAtUtc.AddHours(2), Position.Barista, employee.Id, null);
        await db.SaveChangesAsync();
        var history = await scope.ServiceProvider.GetRequiredService<ShiftAttendanceService>().HistoryAsync(next.Id, default);
        var entry = Assert.Single(history);
        Assert.Equal("Created", entry.Event);
        Assert.Null(entry.ActorId);
        Assert.Equal(first.EndsAtUtc, entry.After.StartsAtUtc);
        Assert.Equal(2, await db.ShiftChangeLogs.CountAsync());
    }
}
