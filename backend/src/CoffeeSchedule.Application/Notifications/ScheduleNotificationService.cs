using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;

namespace CoffeeSchedule.Application.Notifications;

public sealed record PublishedAssignment(Guid EmployeeId, string CoffeeShopName, string TimeZoneId,
    DateTimeOffset StartsAtUtc, DateTimeOffset EndsAtUtc, Position RequiredPosition)
{
    public static PublishedAssignment? From(Shift shift, CoffeeShop shop) =>
        shift.Status == ShiftStatus.Published && shift.AssignedEmployeeId is Guid employeeId
            ? new(employeeId, shop.Name, shop.TimeZoneId, shift.StartsAtUtc, shift.EndsAtUtc, shift.RequiredPosition)
            : null;
}

public interface INotificationService
{
    void ShiftChanged(PublishedAssignment? before, PublishedAssignment? after);
    void SwapDecided(ShiftSwap swap);
}

public interface INotificationSender
{
    void Send(EmployeeNotification notification);
}

public sealed class ScheduleNotificationService(INotificationSender sender, TimeProvider clock) : INotificationService
{
    public void ShiftChanged(PublishedAssignment? before, PublishedAssignment? after)
    {
        if (before == after)
            return;

        if (before != null && before.EmployeeId != after?.EmployeeId)
            Send(before, after == null ? NotificationKind.ShiftCancelled : NotificationKind.ShiftReassigned);
        if (after != null)
            Send(after, before?.EmployeeId == after.EmployeeId ? NotificationKind.ShiftChanged : NotificationKind.ShiftAssigned);
    }

    public void SwapDecided(ShiftSwap swap)
    {
        var kind = swap.Status switch
        {
            SwapStatus.Approved => NotificationKind.SwapApproved,
            SwapStatus.Rejected => NotificationKind.SwapRejected,
            _ => throw new InvalidOperationException("Для уведомления требуется окончательное решение по обмену.")
        };
        // At decision time both shifts are published and already have their final assignees.
        foreach (var shift in new[] { swap.OfferedShift, swap.TargetShift })
            Send(PublishedAssignment.From(shift, shift.CoffeeShop)!, kind);
    }

    private void Send(PublishedAssignment shift, NotificationKind kind) =>
        sender.Send(new EmployeeNotification
        {
            EmployeeId = shift.EmployeeId,
            Kind = kind,
            CoffeeShopName = shift.CoffeeShopName,
            TimeZoneId = shift.TimeZoneId,
            StartsAtUtc = shift.StartsAtUtc,
            EndsAtUtc = shift.EndsAtUtc,
            RequiredPosition = shift.RequiredPosition,
            CreatedAtUtc = clock.GetUtcNow()
        });
}
