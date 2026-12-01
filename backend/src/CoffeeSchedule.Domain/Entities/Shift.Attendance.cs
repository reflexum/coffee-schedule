using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;

namespace CoffeeSchedule.Domain.Entities;

public sealed partial class Shift
{
    public DateTimeOffset? ActualStartUtc { get; private set; }
    public DateTimeOffset? ActualEndUtc { get; private set; }
    public int LatenessMinutes { get; private set; }

    public void CheckIn(DateTimeOffset now, int graceMinutes)
    {
        RequirePublished();
        if (ActualStartUtc.HasValue)
        {
            return;
        }

        if (now < StartsAtUtc || now >= EndsAtUtc)
        {
            throw new ConflictException("Отметить приход можно во время запланированной смены.");
        }

        SetAttendance(now, null, graceMinutes);
    }

    public void CheckOut(DateTimeOffset now)
    {
        RequirePublished();
        if (!ActualStartUtc.HasValue || now <= ActualStartUtc)
        {
            throw new ConflictException("Сначала отметьте начало смены.");
        }

        if (!ActualEndUtc.HasValue)
        {
            ActualEndUtc = now.ToUniversalTime();
            AssignmentVersion++;
        }
    }

    public void CorrectAttendance(DateTimeOffset start, DateTimeOffset? end, DateTimeOffset now, int graceMinutes)
    {
        RequirePublished();
        if (StartsAtUtc > now || start > now || end > now || end <= start)
        {
            throw new DomainException("Отметки должны быть в прошлом, а уход — позже прихода.");
        }

        SetAttendance(start, end, graceMinutes);
    }

    private void SetAttendance(DateTimeOffset start, DateTimeOffset? end, int graceMinutes)
    {
        var minutes = (int)Math.Max(0, (start - StartsAtUtc).TotalMinutes);
        var lateness = minutes >= graceMinutes ? minutes : 0;
        if (ActualStartUtc != start || ActualEndUtc != end || LatenessMinutes != lateness)
        {
            ActualStartUtc = start.ToUniversalTime();
            ActualEndUtc = end?.ToUniversalTime();
            LatenessMinutes = lateness;
            AssignmentVersion++;
        }
    }

    private void RequirePublished()
    {
        if (Status != ShiftStatus.Published || !AssignedEmployeeId.HasValue)
        {
            throw new ConflictException("Отметки доступны только для опубликованной смены с исполнителем.");
        }
    }

    private void RequireUnstarted()
    {
        if (ActualStartUtc.HasValue)
        {
            throw new ConflictException("После отметки прихода нельзя отменить смену или изменить её условия.");
        }
    }
}
