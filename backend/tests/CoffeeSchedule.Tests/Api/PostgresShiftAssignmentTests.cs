using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace CoffeeSchedule.Tests.Api;

[Collection(nameof(PostgresFixture))]
public class PostgresShiftAssignmentTests(PostgresFixture postgres)
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ConcurrentManagersAssigningOverlappingShifts_OnlyOneSucceeds(bool editDrafts)
    {
        var gate = new ConcurrentAssignmentGate();
        await using var application = new ApiTestWebApplicationFactory(postgres);
        await using var factory = application.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(gate))));
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var start = new DateTimeOffset(2026, 12, 10, 8, 0, 0, TimeSpan.Zero);
        var end = start.AddHours(6);
        var firstShop = CoffeeShop.Create("Берег", "Мира, 1", "Europe/Moscow", new(8, 0), new(22, 0));
        var secondShop = CoffeeShop.Create("Двор", "Мира, 2", "Europe/Moscow", new(8, 0), new(22, 0));
        var employee = Employee.Create("Анна", "anna@example.test", "+79990001101", Position.Barista, firstShop.Id);
        employee.GrantShopAccess(secondShop.Id);
        var firstManager = Employee.Create("Мария", "manager1@example.test", "+79990001102", Position.Manager);
        var secondManager = Employee.Create("Борис", "manager2@example.test", "+79990001103", Position.Manager);
        db.AddRange(firstShop, secondShop, employee, firstManager, secondManager);
        var first = Shift.Create(firstShop.Id, start, end, Position.Barista);
        var second = Shift.Create(secondShop.Id, start.AddHours(1), end.AddHours(1), Position.Barista);
        if (editDrafts)
        {
            db.AddRange(first, second);
        }
        await db.SaveChangesAsync();

        if (editDrafts)
        {
            // PostgreSQL may abort one concurrent exclusion check as a deadlock.
            // Exercise that outcome once without relying on the order of index scans.
            await db.Database.ExecuteSqlRawAsync("""
                CREATE SEQUENCE test_save_number;
                CREATE FUNCTION fail_first_update() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                    IF nextval('test_save_number') = 1 THEN
                        RAISE EXCEPTION 'deadlock detected' USING ERRCODE = '40P01';
                    END IF;
                    RETURN NEW;
                END $$;
                CREATE TRIGGER test_concurrent_update BEFORE UPDATE ON shifts
                FOR EACH ROW EXECUTE FUNCTION fail_first_update()
                """);
        }

        var tokens = scope.ServiceProvider.GetRequiredService<IJwtTokenGenerator>();
        using var client1 = factory.CreateClient();
        using var client2 = factory.CreateClient();
        client1.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.GenerateToken(firstManager));
        client2.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.GenerateToken(secondManager));
        Task<HttpResponseMessage> AssignAsync(HttpClient client, Shift shift) => editDrafts
            ? client.PutAsJsonAsync($"/api/v1/shifts/{shift.Id}", new UpdateShiftRequest(
                shift.StartsAtUtc, shift.EndsAtUtc, Position.Barista, employee.Id, null))
            : client.PostAsJsonAsync("/api/v1/shifts", new CreateShiftRequest(
                shift.CoffeeShopId, shift.StartsAtUtc, shift.EndsAtUtc, Position.Barista, employee.Id, null));

        var results = await Task.WhenAll(AssignAsync(client1, first), AssignAsync(client2, second));
        Assert.Equal(new[] { editDrafts ? HttpStatusCode.OK : HttpStatusCode.Created, HttpStatusCode.Conflict },
            results.Select(r => r.StatusCode).Order());
        var assigned = await db.Shifts.AsNoTracking().SingleAsync(s => s.AssignedEmployeeId == employee.Id);

        // The rejected assignment left neither a shift nor an audit row, and retrying the
        // deadlock in the successful request recorded its assignment exactly once.
        Assert.Equal(editDrafts ? 3 : 1, await db.ShiftChangeLogs.CountAsync());
        Assert.Single(await db.ShiftChangeLogs.Where(log => log.ActorId != null).ToListAsync());
        (await client1.PostAsync($"/api/v1/shifts/{assigned.Id}/publish", null)).EnsureSuccessStatusCode();
        var adjacent = new CreateShiftRequest(firstShop.Id, assigned.EndsAtUtc, assigned.EndsAtUtc.AddHours(2),
            Position.Barista, employee.Id, null);
        Assert.Equal(HttpStatusCode.Created, (await client2.PostAsJsonAsync("/api/v1/shifts", adjacent)).StatusCode);
        var overlapping = adjacent with { StartsAt = assigned.StartsAtUtc, EndsAt = assigned.EndsAtUtc };
        Assert.Equal(HttpStatusCode.Conflict, (await client2.PostAsJsonAsync("/api/v1/shifts", overlapping)).StatusCode);
        (await client1.PostAsync($"/api/v1/shifts/{assigned.Id}/cancel", null)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Created, (await client2.PostAsJsonAsync("/api/v1/shifts", overlapping)).StatusCode);
    }

    // Both requests must finish their normal availability check before either writes.
    private sealed class ConcurrentAssignmentGate : SaveChangesInterceptor
    {
        private readonly TaskCompletionSource _bothSaving = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _assignments;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<Shift>().Any(e => e.Entity.AssignedEmployeeId.HasValue))
            {
                if (Interlocked.Increment(ref _assignments) == 2)
                {
                    _bothSaving.TrySetResult();
                }
                await _bothSaving.Task.WaitAsync(TimeSpan.FromSeconds(10), cancellationToken);
            }
            return result;
        }
    }
}
