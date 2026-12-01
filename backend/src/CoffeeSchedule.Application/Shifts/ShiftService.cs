using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Notifications;
using CoffeeSchedule.Application.Profile;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace CoffeeSchedule.Application.Shifts;

public sealed class ShiftService(IAppDbContext dbContext, ShiftAssignmentService assignments, INotificationService notifications)
{
    public async Task<ShiftResponse> CreateAsync(
        CreateShiftRequest request,
        CancellationToken cancellationToken = default)
    {
        var shop = await dbContext.CoffeeShops
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == request.CoffeeShopId, cancellationToken)
            ?? throw new NotFoundException($"Кофейня '{request.CoffeeShopId}' не найдена.");

        if (!shop.IsActive)
        {
            throw new DomainException("Нельзя создать смену в неактивной кофейне.");
        }

        var shift = Shift.Create(
            request.CoffeeShopId,
            request.StartsAt,
            request.EndsAt,
            request.RequiredPosition,
            request.AssignedEmployeeId,
            request.Notes);

        Employee? employee = null;
        IReadOnlyList<string> warnings = [];
        if (request.AssignedEmployeeId.HasValue)
        {
            employee = await assignments.ValidateEmployeeAssignmentAsync(
                request.AssignedEmployeeId.Value,
                request.CoffeeShopId,
                request.RequiredPosition,
                shift.StartsAtUtc,
                shift.EndsAtUtc,
                excludeShiftId: null,
                cancellationToken);

            warnings = await assignments.GetAssignmentWarningsAsync(
                employee,
                shop.TimeZoneId,
                shift.StartsAtUtc,
                shift.EndsAtUtc,
                cancellationToken);
        }

        dbContext.Shifts.Add(shift);
        await dbContext.SaveChangesAsync(cancellationToken);

        return MapToResponse(shift, shop.Name, employee, warnings);
    }

    public async Task<ShiftResponse> UpdateAsync(
        Guid shiftId,
        UpdateShiftRequest request,
        CancellationToken cancellationToken = default)
    {
        var shift = await dbContext.Shifts
            .Include(x => x.CoffeeShop)
            .FirstOrDefaultAsync(x => x.Id == shiftId, cancellationToken)
            ?? throw new NotFoundException($"Смена '{shiftId}' не найдена.");

        var startsAtUtc = request.StartsAt.ToUniversalTime();
        var endsAtUtc = request.EndsAt.ToUniversalTime();

        Employee? employee = null;
        IReadOnlyList<string> warnings = [];
        if (request.AssignedEmployeeId.HasValue)
        {
            employee = await assignments.ValidateEmployeeAssignmentAsync(
                request.AssignedEmployeeId.Value,
                shift.CoffeeShopId,
                request.RequiredPosition,
                startsAtUtc,
                endsAtUtc,
                excludeShiftId: shift.Id,
                cancellationToken);

            warnings = await assignments.GetAssignmentWarningsAsync(
                employee,
                shift.CoffeeShop.TimeZoneId,
                startsAtUtc,
                endsAtUtc,
                cancellationToken);
        }

        var before = PublishedAssignment.From(shift, shift.CoffeeShop);
        shift.UpdateSchedule(
            request.StartsAt,
            request.EndsAt,
            request.RequiredPosition,
            request.AssignedEmployeeId,
            request.Notes);
        notifications.ShiftChanged(before, PublishedAssignment.From(shift, shift.CoffeeShop));

        await dbContext.SaveChangesAsync(cancellationToken);

        return MapToResponse(shift, shift.CoffeeShop.Name, employee, warnings);
    }

    public async Task<ShiftResponse> PublishAsync(
        Guid shiftId,
        CancellationToken cancellationToken = default)
    {
        var shift = await dbContext.Shifts
            .Include(x => x.CoffeeShop)
            .Include(x => x.AssignedEmployee)
            .FirstOrDefaultAsync(x => x.Id == shiftId, cancellationToken)
            ?? throw new NotFoundException($"Смена '{shiftId}' не найдена.");

        var before = PublishedAssignment.From(shift, shift.CoffeeShop);
        shift.Publish();
        notifications.ShiftChanged(before, PublishedAssignment.From(shift, shift.CoffeeShop));
        await dbContext.SaveChangesAsync(cancellationToken);

        return MapToResponse(shift, shift.CoffeeShop.Name, shift.AssignedEmployee);
    }

    public async Task<PublishScheduleResponse> PublishShopScheduleAsync(
        Guid coffeeShopId,
        PublishScheduleRequest request,
        CancellationToken cancellationToken = default)
    {
        var shop = await dbContext.CoffeeShops
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == coffeeShopId, cancellationToken)
            ?? throw new NotFoundException($"Кофейня '{coffeeShopId}' не найдена.");

        var fromUtc = request.From.ToUniversalTime();
        var toUtc = request.To.ToUniversalTime();

        var draftShifts = await dbContext.Shifts
            .Include(x => x.AssignedEmployee)
            .Where(x => x.CoffeeShopId == coffeeShopId
                        && x.Status == ShiftStatus.Draft
                        && x.StartsAtUtc < toUtc
                        && fromUtc < x.EndsAtUtc)
            .OrderBy(x => x.StartsAtUtc)
            .ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);

        if (draftShifts.Any(x => x.AssignedEmployeeId is null))
        {
            throw new DomainException(
                "Нельзя опубликовать график: в выбранном периоде есть смены без назначенного сотрудника.");
        }

        var publishedAt = DateTimeOffset.UtcNow;
        foreach (var shift in draftShifts)
        {
            shift.Publish(publishedAt);
            notifications.ShiftChanged(null, PublishedAssignment.From(shift, shop));
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        var responses = draftShifts
            .Select(s => MapToResponse(s, shop.Name, s.AssignedEmployee))
            .ToList();

        return new PublishScheduleResponse(coffeeShopId, responses.Count, responses);
    }

    public async Task<ShiftResponse> CancelAsync(
        Guid shiftId,
        CancellationToken cancellationToken = default)
    {
        var shift = await dbContext.Shifts
            .Include(x => x.CoffeeShop)
            .Include(x => x.AssignedEmployee)
            .FirstOrDefaultAsync(x => x.Id == shiftId, cancellationToken)
            ?? throw new NotFoundException($"Смена '{shiftId}' не найдена.");

        var before = PublishedAssignment.From(shift, shift.CoffeeShop);
        shift.Cancel();
        notifications.ShiftChanged(before, null);
        await dbContext.SaveChangesAsync(cancellationToken);

        return MapToResponse(shift, shift.CoffeeShop.Name, shift.AssignedEmployee);
    }

    public async Task<IReadOnlyList<ShiftResponse>> GetShopScheduleAsync(
        Guid coffeeShopId,
        DateTimeOffset from,
        DateTimeOffset to,
        ShiftStatus? status,
        Guid? restrictedToEmployee,
        CancellationToken cancellationToken = default)
    {
        var query = await GetShopShiftsQueryAsync(coffeeShopId, from, to, status, restrictedToEmployee, cancellationToken);
        var shifts = await query.Include(x => x.CoffeeShop).Include(x => x.AssignedEmployee).ToListAsync(cancellationToken);
        return shifts.Select(s => MapToResponse(s, s.CoffeeShop.Name, s.AssignedEmployee,
            includeAttendance: !restrictedToEmployee.HasValue || s.AssignedEmployeeId == restrictedToEmployee)).ToList();
    }

    public async Task<IReadOnlyList<ShopCalendarShift>> GetShopCalendarAsync(
        Guid coffeeShopId,
        DateTimeOffset from,
        DateTimeOffset to,
        ShiftStatus? status,
        Guid? restrictedToEmployee,
        CancellationToken cancellationToken = default)
    {
        var query = await GetShopShiftsQueryAsync(coffeeShopId, from, to, status, restrictedToEmployee, cancellationToken);
        return await query.Select(s => new ShopCalendarShift(s.Id, s.StartsAtUtc, s.EndsAtUtc, s.RequiredPosition,
            s.AssignedEmployeeId, s.AssignedEmployee == null ? null : s.AssignedEmployee.FullName,
            EmployeeAvatar.ToDataUrl(s.AssignedEmployee == null ? null : s.AssignedEmployee.AvatarJpeg),
            s.AssignedEmployee == null ? null : s.AssignedEmployee.Position)).ToListAsync(cancellationToken);
    }

    private async Task<IQueryable<Shift>> GetShopShiftsQueryAsync(
        Guid coffeeShopId,
        DateTimeOffset from,
        DateTimeOffset to,
        ShiftStatus? status,
        Guid? restrictedToEmployee,
        CancellationToken cancellationToken = default)
    {
        var access = dbContext.EmployeeShopAccesses.Where(a =>
            a.CoffeeShopId == coffeeShopId && a.EmployeeId == restrictedToEmployee && a.Employee.IsActive);
        if (restrictedToEmployee.HasValue && !await access.AnyAsync(cancellationToken))
        {
            throw new ForbiddenException("Вы не закреплены за этой кофейней.");
        }

        var shopExists = await dbContext.CoffeeShops
            .AnyAsync(x => x.Id == coffeeShopId, cancellationToken);

        if (!shopExists)
        {
            throw new NotFoundException($"Кофейня '{coffeeShopId}' не найдена.");
        }

        var fromUtc = from.ToUniversalTime();
        var toUtc = to.ToUniversalTime();

        if (fromUtc >= toUtc)
        {
            throw new DomainException("Дата окончания периода должна быть больше даты начала.");
        }

        var query = dbContext.Shifts
            .AsNoTracking()
            .Where(x => x.CoffeeShopId == coffeeShopId
                        && x.StartsAtUtc < toUtc
                        && fromUtc < x.EndsAtUtc);

        if (restrictedToEmployee.HasValue)
        {
            query = query.Where(shift => shift.Status == ShiftStatus.Published && access.Any());
        }
        else if (status.HasValue)
        {
            query = query.Where(x => x.Status == status.Value);
        }

        return query.OrderBy(s => s.StartsAtUtc).ThenBy(s => s.Id);
    }

    private static ShiftResponse MapToResponse(
        Shift shift,
        string coffeeShopName,
        Employee? assignedEmployee,
        IReadOnlyList<string>? warnings = null,
        bool includeAttendance = true) =>
        new(
            shift.Id,
            shift.CoffeeShopId,
            coffeeShopName,
            shift.StartsAtUtc,
            shift.EndsAtUtc,
            shift.RequiredPosition,
            shift.AssignedEmployeeId,
            assignedEmployee?.FullName,
            EmployeeAvatar.ToDataUrl(assignedEmployee?.AvatarJpeg),
            assignedEmployee?.Position,
            shift.Status,
            shift.Notes,
            shift.PublishedAtUtc,
            warnings is { Count: > 0 } ? warnings : null,
            includeAttendance ? AttendanceResponse.From(shift) : null);
}
