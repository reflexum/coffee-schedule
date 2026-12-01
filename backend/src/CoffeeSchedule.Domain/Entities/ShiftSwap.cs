using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;

namespace CoffeeSchedule.Domain.Entities;

public sealed class ShiftSwap
{
    private ShiftSwap() { }

    public Guid Id { get; private set; }
    public SwapStatus Status { get; private set; }
    public DateTimeOffset CreatedAtUtc { get; private set; }
    public DateTimeOffset? PeerAcceptedAtUtc { get; private set; }

    public Guid OfferedShiftId { get; private set; }
    public Shift OfferedShift { get; private set; } = null!;
    public Guid RequesterId { get; private set; }
    public Employee Requester { get; private set; } = null!;
    public DateTimeOffset OfferedStartUtc { get; private set; }
    public DateTimeOffset OfferedEndUtc { get; private set; }
    public int OfferedVersion { get; private set; }

    public Guid TargetShiftId { get; private set; }
    public Shift TargetShift { get; private set; } = null!;
    public Guid PeerId { get; private set; }
    public Employee Peer { get; private set; } = null!;
    public DateTimeOffset TargetStartUtc { get; private set; }
    public DateTimeOffset TargetEndUtc { get; private set; }
    public int TargetVersion { get; private set; }

    public static ShiftSwap Create(Shift offered, Shift target, DateTimeOffset now)
    {
        if (offered.Status != ShiftStatus.Published || target.Status != ShiftStatus.Published ||
            offered.StartsAtUtc <= now || target.StartsAtUtc <= now)
        {
            throw new ConflictException("Обмен доступен только для будущих опубликованных смен.");
        }

        if (offered.AssignedEmployeeId is not Guid requesterId || target.AssignedEmployeeId is not Guid peerId ||
            requesterId == peerId || offered.Id == target.Id)
        {
            throw new ConflictException("Для обмена выберите смены двух разных бариста.");
        }

        return new ShiftSwap
        {
            Id = Guid.NewGuid(),
            Status = SwapStatus.PendingPeer,
            CreatedAtUtc = now,
            OfferedShift = offered,
            OfferedShiftId = offered.Id,
            RequesterId = requesterId,
            OfferedStartUtc = offered.StartsAtUtc,
            OfferedEndUtc = offered.EndsAtUtc,
            OfferedVersion = offered.AssignmentVersion,
            TargetShift = target,
            TargetShiftId = target.Id,
            PeerId = peerId,
            TargetStartUtc = target.StartsAtUtc,
            TargetEndUtc = target.EndsAtUtc,
            TargetVersion = target.AssignmentVersion
        };
    }

    public SwapStatus EffectiveStatus(DateTimeOffset now)
    {
        if (Status is SwapStatus.PendingPeer or SwapStatus.PendingManager &&
            (OfferedStartUtc <= now || TargetStartUtc <= now ||
             OfferedVersion != OfferedShift.AssignmentVersion || TargetVersion != TargetShift.AssignmentVersion))
        {
            return SwapStatus.Expired;
        }

        return Status;
    }

    public void PeerResponse(bool accept, DateTimeOffset now)
    {
        RequireStatus(SwapStatus.PendingPeer, now);
        Status = accept ? SwapStatus.PendingManager : SwapStatus.Rejected;
        if (accept)
        {
            PeerAcceptedAtUtc = now;
        }
    }

    public void ManagerResponse(bool approve, DateTimeOffset now)
    {
        RequireStatus(SwapStatus.PendingManager, now);
        if (approve)
        {
            OfferedShift.UpdateSchedule(OfferedStartUtc, OfferedEndUtc, OfferedShift.RequiredPosition, PeerId, OfferedShift.Notes, now);
            TargetShift.UpdateSchedule(TargetStartUtc, TargetEndUtc, TargetShift.RequiredPosition, RequesterId, TargetShift.Notes, now);
        }
        Status = approve ? SwapStatus.Approved : SwapStatus.Rejected;
    }

    private void RequireStatus(SwapStatus expected, DateTimeOffset now)
    {
        var current = EffectiveStatus(now);
        if (current == SwapStatus.Expired)
        {
            throw new ConflictException("Смены изменились или уже начались. Заявка утратила силу.");
        }
        if (current != expected)
        {
            throw new ConflictException("Заявка уже обработана или ожидает другого участника.");
        }
    }
}
