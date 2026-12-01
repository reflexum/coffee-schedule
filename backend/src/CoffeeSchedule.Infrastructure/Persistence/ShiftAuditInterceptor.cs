using System.Text.Json;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace CoffeeSchedule.Infrastructure.Persistence;

internal sealed class ShiftAuditInterceptor(ICurrentUserService? user, ShiftCorrectionContext? correction, TimeProvider clock)
    : SaveChangesInterceptor
{
    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        RecordChanges(eventData.Context!);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
        InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        RecordChanges(eventData.Context!);
        return ValueTask.FromResult(result);
    }

    private void RecordChanges(DbContext db)
    {
        // A failed save leaves its entries tracked. Rebuild them from the current shift
        // values so that correcting a failed assignment and retrying records the successful change.
        foreach (var pending in db.ChangeTracker.Entries<ShiftChangeLog>().Where(e => e.State == EntityState.Added).ToList())
        {
            pending.State = EntityState.Detached;
        }
        var changes = db.ChangeTracker.Entries<Shift>().Where(e => e.State is EntityState.Added or EntityState.Modified).ToList();
        var logs = db.Set<ShiftChangeLog>();
        foreach (var entry in changes)
        {
            var before = entry.State == EntityState.Added ? null : Snapshot(entry.OriginalValues);
            var after = Snapshot(entry.CurrentValues);
            if (before == after)
            {
                continue;
            }

            var reason = correction?.ShiftId == entry.Entity.Id ? correction.Reason : null;
            logs.Add(new ShiftChangeLog
            {
                Id = Guid.NewGuid(),
                ShiftId = entry.Entity.Id,
                ActorId = user?.EmployeeId,
                OccurredAtUtc = clock.GetUtcNow(),
                Event = EventName(before, after, reason),
                Before = before == null ? null : JsonSerializer.Serialize(before),
                After = JsonSerializer.Serialize(after),
                Reason = reason
            });
        }
    }

    private static ShiftAuditState Snapshot(PropertyValues values) =>
        new(values.GetValue<Guid>(nameof(Shift.CoffeeShopId)), values.GetValue<DateTimeOffset>(nameof(Shift.StartsAtUtc)),
            values.GetValue<DateTimeOffset>(nameof(Shift.EndsAtUtc)), values.GetValue<Position>(nameof(Shift.RequiredPosition)),
            values.GetValue<Guid?>(nameof(Shift.AssignedEmployeeId)), values.GetValue<ShiftStatus>(nameof(Shift.Status)),
            values.GetValue<string?>(nameof(Shift.Notes)), values.GetValue<DateTimeOffset?>(nameof(Shift.ActualStartUtc)),
            values.GetValue<DateTimeOffset?>(nameof(Shift.ActualEndUtc)), values.GetValue<int>(nameof(Shift.LatenessMinutes)));

    private static string EventName(ShiftAuditState? before, ShiftAuditState after, string? reason) => before switch
    {
        null => "Created",
        _ when reason != null => "AttendanceCorrected",
        _ when before.ActualStartUtc != after.ActualStartUtc => "CheckedIn",
        _ when before.ActualEndUtc != after.ActualEndUtc => "CheckedOut",
        _ when before.Status != after.Status => after.Status.ToString(),
        _ when before.AssignedEmployeeId != after.AssignedEmployeeId => "Reassigned",
        _ when before.StartsAtUtc != after.StartsAtUtc || before.EndsAtUtc != after.EndsAtUtc => "Rescheduled",
        _ => "Updated"
    };
}
