using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Profile;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace CoffeeSchedule.Application.Shifts;

public sealed class ShiftAssignmentService(IAppDbContext dbContext)
{
    public async Task<IReadOnlyList<AssignmentCandidateResponse>> GetCandidatesAsync(
        Guid shopId, DateTimeOffset startsAt, DateTimeOffset endsAt, Position requiredPosition,
        Guid? excludeShiftId, CancellationToken cancellationToken)
    {
        Shift.ValidateWindow(startsAt, endsAt, requiredPosition);
        var zoneId = await dbContext.CoffeeShops
            .Where(shop => shop.Id == shopId)
            .Select(shop => shop.TimeZoneId)
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException($"Кофейня '{shopId}' не найдена.");
        if (excludeShiftId.HasValue && !await dbContext.Shifts.AnyAsync(
                shift => shift.Id == excludeShiftId && shift.CoffeeShopId == shopId, cancellationToken))
        {
            throw new NotFoundException("Редактируемая смена не найдена в выбранной кофейне.");
        }

        var positions = Enum.GetValues<Position>().Where(p => Shift.IsPositionCompatible(p, requiredPosition)).ToArray();
        var employees = await dbContext.EmployeeShopAccesses
            .Where(access => access.CoffeeShopId == shopId && access.Employee.IsActive && positions.Contains(access.Employee.Position))
            .Select(access => new { access.EmployeeId, access.Employee.FullName, access.Employee.Position, access.Employee.AvatarJpeg, access.Employee.MedicalValidUntil })
            .OrderBy(employee => employee.FullName)
            .ThenBy(employee => employee.EmployeeId)
            .ToListAsync(cancellationToken);
        if (employees.Count == 0)
        {
            return [];
        }

        var ids = employees.Select(e => e.EmployeeId).ToArray();
        var busy = await OverlappingShifts(startsAt.ToUniversalTime(), endsAt.ToUniversalTime(), excludeShiftId)
            .Where(s => s.AssignedEmployeeId.HasValue && ids.Contains(s.AssignedEmployeeId.Value))
            .OrderBy(s => s.StartsAtUtc)
            .Select(s => new { EmployeeId = s.AssignedEmployeeId!.Value, Shift = new BusyShiftResponse(s.CoffeeShop.Name, s.StartsAtUtc, s.EndsAtUtc) })
            .ToListAsync(cancellationToken);
        var busyByEmployee = busy.ToLookup(item => item.EmployeeId, item => item.Shift);

        var preferences = await MatchingPreferencesAsync(dbContext.ShiftPreferences.Where(p => ids.Contains(p.EmployeeId)),
            zoneId, startsAt, endsAt, cancellationToken);
        var preferencesByEmployee = preferences.ToLookup(p => p.EmployeeId, p =>
            new AssignmentPreferenceResponse(p.Date, p.StartTime, p.EndTime, p.Type, p.Comment));

        var lastDay = LastDayWorked(endsAt, zoneId);
        return employees.Select(e => new AssignmentCandidateResponse(e.EmployeeId, e.FullName, e.Position,
            busyByEmployee[e.EmployeeId].ToList(), preferencesByEmployee[e.EmployeeId].ToList(), EmployeeAvatar.ToDataUrl(e.AvatarJpeg),
            e.MedicalValidUntil < lastDay)).ToList();
    }

    internal async Task<Employee> ValidateEmployeeAssignmentAsync(
        Guid employeeId,
        Guid coffeeShopId,
        Position requiredPosition,
        DateTimeOffset startsAtUtc,
        DateTimeOffset endsAtUtc,
        Guid? excludeShiftId,
        CancellationToken cancellationToken)
    {
        var employee = await dbContext.Employees
            .AsNoTracking()
            .Include(x => x.ShopAccesses)
            .FirstOrDefaultAsync(x => x.Id == employeeId, cancellationToken)
            ?? throw new NotFoundException($"Сотрудник '{employeeId}' не найден.");

        if (!employee.IsActive)
        {
            throw new DomainException("Нельзя назначить неактивного сотрудника на смену.");
        }

        if (!employee.HasAccessToShop(coffeeShopId))
        {
            throw new DomainException("Сотрудник не закреплён за выбранной кофейней.");
        }

        if (!Shift.IsPositionCompatible(employee.Position, requiredPosition))
        {
            throw new DomainException(
                $"Должность сотрудника ({employee.Position}) недостаточна для позиции '{requiredPosition}'.");
        }

        var overlappingShift = await OverlappingShifts(startsAtUtc, endsAtUtc, excludeShiftId)
            .Include(x => x.CoffeeShop)
            .FirstOrDefaultAsync(x => x.AssignedEmployeeId == employeeId, cancellationToken);

        if (overlappingShift is not null)
        {
            throw new ConflictException(
                $"Сотрудник '{employee.FullName}' уже назначен на пересекающуюся смену в кофейне '{overlappingShift.CoffeeShop.Name}' ({overlappingShift.StartsAtUtc:HH:mm}–{overlappingShift.EndsAtUtc:HH:mm} UTC).");
        }

        return employee;
    }

    private IQueryable<Shift> OverlappingShifts(DateTimeOffset startsAtUtc, DateTimeOffset endsAtUtc, Guid? excludeShiftId) =>
        dbContext.Shifts.AsNoTracking().Where(s =>
            s.Status != ShiftStatus.Cancelled && (!excludeShiftId.HasValue || s.Id != excludeShiftId)
            && s.StartsAtUtc < endsAtUtc && startsAtUtc < s.EndsAtUtc);

    internal async Task<IReadOnlyList<string>> GetAssignmentWarningsAsync(
        Employee employee, string timeZoneId, DateTimeOffset startsAt, DateTimeOffset endsAt, CancellationToken cancellationToken)
    {
        var unavailable = dbContext.ShiftPreferences.Where(p => p.EmployeeId == employee.Id && p.Type == PreferenceType.Unavailable);
        var preferences = await MatchingPreferencesAsync(unavailable, timeZoneId, startsAt, endsAt, cancellationToken);
        var warnings = preferences.Select(p =>
        {
            var window = p.StartTime.HasValue && p.EndTime.HasValue
                ? $"{p.StartTime.Value:HH:mm}–{p.EndTime.Value:HH:mm}" : "весь день";
            var comment = string.IsNullOrWhiteSpace(p.Comment) ? string.Empty : $" ({p.Comment})";
            return $"У сотрудника отмечена недоступность на {p.Date:yyyy-MM-dd} ({window}){comment}.";
        }).ToList();
        if (employee.MedicalValidUntil < LastDayWorked(endsAt, timeZoneId))
            warnings.Add("На дату смены у сотрудника просрочен медосмотр.");
        return warnings;
    }

    internal static DateOnly LastDayWorked(DateTimeOffset endsAt, string timeZoneId) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(endsAt.AddTicks(-1), timeZoneId).DateTime);

    private static async Task<IReadOnlyList<ShiftPreference>> MatchingPreferencesAsync(
        IQueryable<ShiftPreference> query, string timeZoneId, DateTimeOffset startsAt, DateTimeOffset endsAt,
        CancellationToken cancellationToken)
    {
        if (endsAt <= startsAt)
        {
            return [];
        }

        var ranges = LocalTimeRanges(startsAt, endsAt, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId));
        var firstDay = DateOnly.FromDateTime(ranges.Min(range => range.First));
        var lastDay = DateOnly.FromDateTime(ranges.Max(range => range.Last));
        var preferences = await query.AsNoTracking().Where(p => p.Date >= firstDay && p.Date <= lastDay)
            .OrderBy(p => p.Date).ThenBy(p => p.StartTime).ToListAsync(cancellationToken);
        return preferences.Where(p =>
        {
            var first = p.Date.ToDateTime(p.StartTime ?? TimeOnly.MinValue);
            var last = p.EndTime is { } end ? p.Date.ToDateTime(end).AddTicks(-1) : p.Date.ToDateTime(TimeOnly.MaxValue);
            return ranges.Any(range => first <= range.Last && range.First <= last);
        }).ToList();
    }

    private static (DateTime First, DateTime Last)[] LocalTimeRanges(
        DateTimeOffset startsAt, DateTimeOffset endsAt, TimeZoneInfo zone)
    {
        // Include the last instant worked, so midnight never pulls in the following day's preferences.
        var first = TimeZoneInfo.ConvertTime(startsAt, zone);
        var last = TimeZoneInfo.ConvertTime(endsAt.AddTicks(-1), zone);
        if (first.Offset == last.Offset)
        {
            return [(first.DateTime, last.DateTime)];
        }

        // A shift spans at most 24 hours. Split at the clock change so skipped or repeated
        // wall times match only when the employee actually works during those minutes.
        var lo = startsAt.UtcTicks;
        var hi = endsAt.UtcTicks - 1;
        while (hi - lo > 1)
        {
            var mid = lo + (hi - lo) / 2;
            if (zone.GetUtcOffset(new DateTimeOffset(mid, TimeSpan.Zero)) == first.Offset)
                lo = mid;
            else
                hi = mid;
        }
        var before = TimeZoneInfo.ConvertTime(new DateTimeOffset(lo, TimeSpan.Zero), zone);
        var after = TimeZoneInfo.ConvertTime(new DateTimeOffset(hi, TimeSpan.Zero), zone);
        return [(first.DateTime, before.DateTime), (after.DateTime, last.DateTime)];
    }
}
