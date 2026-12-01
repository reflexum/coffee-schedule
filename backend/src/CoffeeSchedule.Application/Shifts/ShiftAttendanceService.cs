using System.Text.Json;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CoffeeSchedule.Application.Shifts;

public sealed class ShiftAttendanceService(IAppDbContext db, TimeProvider clock, IOptions<AttendanceSettings> settings,
    ShiftCorrectionContext correction)
{
    public async Task<AttendanceResponse> MarkAsync(Guid shiftId, Guid employeeId, bool checkIn, CancellationToken ct)
    {
        var shift = await FindAsync(shiftId, ct);
        if (shift.AssignedEmployeeId != employeeId ||
            !await db.Employees.AnyAsync(e => e.Id == employeeId && e.IsActive, ct))
        {
            throw new ForbiddenException("Отметить время может только исполнитель смены.");
        }

        if (checkIn)
        {
            shift.CheckIn(clock.GetUtcNow(), settings.Value.GraceMinutes);
        }
        else
        {
            shift.CheckOut(clock.GetUtcNow());
        }

        await db.SaveChangesAsync(ct);
        return AttendanceResponse.From(shift);
    }

    public async Task<AttendanceResponse> CorrectAsync(Guid shiftId, CorrectAttendanceRequest request, CancellationToken ct)
    {
        var shift = await FindAsync(shiftId, ct);
        shift.CorrectAttendance(request.ActualStartUtc, request.ActualEndUtc, clock.GetUtcNow(), settings.Value.GraceMinutes);
        correction.ShiftId = shiftId;
        correction.Reason = request.Reason.Trim();
        try
        {
            await db.SaveChangesAsync(ct);
        }
        finally
        {
            correction.ShiftId = null;
            correction.Reason = null;
        }
        return AttendanceResponse.From(shift);
    }

    public async Task<IReadOnlyList<ShiftHistoryResponse>> HistoryAsync(Guid shiftId, CancellationToken ct)
    {
        if (!await db.Shifts.AnyAsync(s => s.Id == shiftId, ct))
        {
            throw new NotFoundException("Смена не найдена.");
        }
        var entries = await db.ShiftChangeLogs.AsNoTracking().Where(e => e.ShiftId == shiftId)
            .OrderBy(e => e.OccurredAtUtc).ThenBy(e => e.Id)
            .Select(e => new
            {
                e.Id,
                e.ShiftId,
                e.ActorId,
                ActorName = e.Actor == null ? null : e.Actor.FullName,
                e.OccurredAtUtc,
                e.Event,
                e.Before,
                e.After,
                e.Reason
            }).ToListAsync(ct);
        var history = entries.Select(e => new ShiftHistoryResponse(e.Id, e.ShiftId, e.ActorId, e.ActorName, e.OccurredAtUtc, e.Event,
            e.Before == null ? null : JsonSerializer.Deserialize<ShiftAuditState>(e.Before),
            JsonSerializer.Deserialize<ShiftAuditState>(e.After)!, e.Reason)).ToList();

        var ids = history.SelectMany(e => new[] { e.Before?.AssignedEmployeeId, e.After.AssignedEmployeeId })
            .OfType<Guid>().Distinct().ToList();
        var names = await db.Employees.Where(e => ids.Contains(e.Id)).ToDictionaryAsync(e => e.Id, e => e.FullName, ct);
        ShiftAuditState WithName(ShiftAuditState state) => state with
        {
            AssignedEmployeeName = state.AssignedEmployeeId is Guid id ? names.GetValueOrDefault(id) : null
        };
        return history.Select(e => e with { Before = e.Before == null ? null : WithName(e.Before), After = WithName(e.After) }).ToList();
    }

    private async Task<Shift> FindAsync(Guid id, CancellationToken ct) =>
        await db.Shifts.SingleOrDefaultAsync(s => s.Id == id, ct) ?? throw new NotFoundException("Смена не найдена.");
}
