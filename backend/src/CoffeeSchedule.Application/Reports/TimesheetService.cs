using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CoffeeSchedule.Application.Reports;

public sealed record ReportShop(Guid Id, string Name, string TimeZoneId);

public sealed record TimesheetRow(Guid EmployeeId, string FullName, Position Position, decimal PlannedHours,
    decimal WorkedHours, decimal OvertimeHours, decimal NightHours, decimal HolidayHours, int LateCount, int LatenessMinutes);

public sealed record Timesheet(ReportShop CoffeeShop, DateOnly From, DateOnly To, IReadOnlyList<TimesheetRow> Employees);

public sealed class TimesheetService(IAppDbContext db, ICurrentUserService currentUser, IOptions<ReportSettings> settings)
{
    public async Task<IReadOnlyList<ReportShop>> ListShopsAsync(CancellationToken ct)
    {
        await RequireAccessAsync(ct);
        return await db.CoffeeShops.AsNoTracking().OrderBy(s => s.Name).ThenBy(s => s.Id)
            .Select(s => new ReportShop(s.Id, s.Name, s.TimeZoneId)).ToListAsync(ct);
    }

    public async Task<Timesheet> GetAsync(Guid coffeeShopId, DateOnly from, DateOnly to, CancellationToken ct)
    {
        await RequireAccessAsync(ct);
        var shop = await db.CoffeeShops.Where(s => s.Id == coffeeShopId)
            .Select(s => new ReportShop(s.Id, s.Name, s.TimeZoneId)).SingleOrDefaultAsync(ct)
            ?? throw new NotFoundException("Кофейня не найдена.");
        var rules = settings.Value.Shops.GetValueOrDefault(coffeeShopId.ToString()) ?? new ShopTimeRules();
        var calendar = new TimesheetCalendar(from, to, TimeZoneInfo.FindSystemTimeZoneById(shop.TimeZoneId), rules);
        var shifts = await db.Shifts.Where(s => s.CoffeeShopId == coffeeShopId && s.Status == ShiftStatus.Published
                && s.AssignedEmployeeId != null
                && ((s.StartsAtUtc < calendar.LatestUtc && s.EndsAtUtc > calendar.EarliestUtc)
                    || (s.ActualStartUtc < calendar.LatestUtc && s.ActualEndUtc > calendar.EarliestUtc)))
            .Select(s => new
            {
                EmployeeId = s.AssignedEmployeeId!.Value,
                s.AssignedEmployee!.FullName,
                s.AssignedEmployee.Position,
                s.StartsAtUtc,
                s.EndsAtUtc,
                s.ActualStartUtc,
                s.ActualEndUtc,
                s.LatenessMinutes
            })
            .ToListAsync(ct);

        var rows = new List<TimesheetRow>();
        foreach (var group in shifts.GroupBy(s => (s.EmployeeId, s.FullName, s.Position)))
        {
            var planned = TimeSpan.Zero;
            var worked = TimeSpan.Zero;
            var overtime = TimeSpan.Zero;
            var night = TimeSpan.Zero;
            var holiday = TimeSpan.Zero;
            var lateCount = 0;
            var lateMinutes = 0;
            foreach (var shift in group)
            {
                planned += calendar.Measure(shift.StartsAtUtc, shift.EndsAtUtc).Total;
                if (shift.LatenessMinutes > 0 && calendar.Contains(shift.StartsAtUtc))
                {
                    lateCount++;
                    lateMinutes += shift.LatenessMinutes;
                }
                if (shift.ActualStartUtc is not { } start || shift.ActualEndUtc is not { } end) continue;
                var actual = calendar.Measure(start, end);
                worked += actual.Total;
                night += actual.Night;
                holiday += actual.Holiday;
                var plannedDuration = shift.EndsAtUtc - shift.StartsAtUtc;
                if (end - start > plannedDuration)
                    overtime += calendar.Measure(start + plannedDuration, end).Total;
            }
            if (planned == TimeSpan.Zero && worked == TimeSpan.Zero && lateCount == 0) continue;
            rows.Add(new TimesheetRow(group.Key.EmployeeId, group.Key.FullName, group.Key.Position, Hours(planned),
                Hours(worked), Hours(overtime), Hours(night), Hours(holiday), lateCount, lateMinutes));
        }

        return new Timesheet(shop, from, to, rows.OrderBy(r => r.FullName, StringComparer.Ordinal).ThenBy(r => r.EmployeeId).ToArray());
    }

    private static decimal Hours(TimeSpan duration) =>
        Math.Round((decimal)duration.Ticks / TimeSpan.TicksPerHour, 2, MidpointRounding.AwayFromZero);

    private async Task RequireAccessAsync(CancellationToken ct)
    {
        var id = currentUser.EmployeeId ?? throw new UnauthorizedException("Не удалось определить сотрудника.");
        var position = await db.Employees.Where(e => e.Id == id && e.IsActive)
            .Select(e => (Position?)e.Position).SingleOrDefaultAsync(ct);
        if (position == null || !settings.Value.CanRead(id, position.Value))
            throw new ForbiddenException("Табель доступен управляющему и администратору.");
    }
}
