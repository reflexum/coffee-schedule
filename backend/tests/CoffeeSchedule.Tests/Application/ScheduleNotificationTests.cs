using CoffeeSchedule.Application.Notifications;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;

namespace CoffeeSchedule.Tests.Application;

public sealed class ScheduleNotificationTests
{
    private readonly RecordingSender _sender = new();
    private readonly PublishedAssignment _anna = new(Guid.NewGuid(), "Берег", "Europe/Moscow",
        DateTimeOffset.UtcNow.AddDays(1), DateTimeOffset.UtcNow.AddDays(1).AddHours(6), Position.Barista);

    [Fact]
    public void ReassignmentNotifiesEachBaristaAboutTheirOwnTimeSlot()
    {
        var boris = _anna with { EmployeeId = Guid.NewGuid(), StartsAtUtc = _anna.StartsAtUtc.AddHours(1) };
        new ScheduleNotificationService(_sender, TimeProvider.System).ShiftChanged(_anna, boris);

        Assert.Collection(_sender.Messages,
            old => AssertMessage(old, _anna, NotificationKind.ShiftReassigned),
            replacement => AssertMessage(replacement, boris, NotificationKind.ShiftAssigned));
    }

    [Fact]
    public void OnlyVisibleChangesCreateMessagesAndEachMessageKeepsTheShiftAtThatTime()
    {
        var notifications = new ScheduleNotificationService(_sender, TimeProvider.System);
        var later = _anna with { EndsAtUtc = _anna.EndsAtUtc.AddHours(2) };
        notifications.ShiftChanged(null, null);
        notifications.ShiftChanged(null, _anna);
        notifications.ShiftChanged(_anna, _anna with { });
        notifications.ShiftChanged(_anna, later);
        notifications.ShiftChanged(later, null);
        Assert.Collection(_sender.Messages,
            published => AssertMessage(published, _anna, NotificationKind.ShiftAssigned),
            updated => AssertMessage(updated, later, NotificationKind.ShiftChanged),
            cancelled => AssertMessage(cancelled, later, NotificationKind.ShiftCancelled));
    }

    private static void AssertMessage(EmployeeNotification message, PublishedAssignment shift, NotificationKind kind)
    {
        Assert.Equal(kind, message.Kind);
        Assert.Equal(shift.EmployeeId, message.EmployeeId);
        Assert.Equal(shift.CoffeeShopName, message.CoffeeShopName);
        Assert.Equal(shift.TimeZoneId, message.TimeZoneId);
        Assert.Equal(shift.StartsAtUtc, message.StartsAtUtc);
        Assert.Equal(shift.EndsAtUtc, message.EndsAtUtc);
        Assert.Equal(shift.RequiredPosition, message.RequiredPosition);
        Assert.Null(message.ReadAtUtc);
    }

    private sealed class RecordingSender : INotificationSender
    {
        public List<EmployeeNotification> Messages { get; } = [];
        public void Send(EmployeeNotification notification) => Messages.Add(notification);
    }
}
