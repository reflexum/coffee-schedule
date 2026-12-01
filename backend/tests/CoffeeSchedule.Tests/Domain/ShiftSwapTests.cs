using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;

namespace CoffeeSchedule.Tests.Domain;

public sealed class ShiftSwapTests
{
    private static readonly DateTimeOffset Now = new(2030, 3, 5, 6, 0, 0, TimeSpan.Zero);

    [Fact]
    public void ApprovalRequiresPeerConsent_AndSwapsOnlyTheExecutors()
    {
        var offered = Published(Now.AddDays(1));
        var target = Published(Now.AddDays(2));
        var originalInitiator = offered.AssignedEmployeeId;
        var originalPeer = target.AssignedEmployeeId;
        var swap = ShiftSwap.Create(offered, target, Now);
        Assert.Equal(SwapStatus.PendingPeer, swap.Status);
        Assert.Throws<ConflictException>(() => swap.ManagerResponse(true, Now));
        swap.PeerResponse(true, Now);
        Assert.Equal(SwapStatus.PendingManager, swap.Status);
        Assert.Equal(originalInitiator, offered.AssignedEmployeeId);
        Assert.Equal(originalPeer, target.AssignedEmployeeId);

        swap.ManagerResponse(true, Now);
        Assert.Equal(SwapStatus.Approved, swap.Status);
        Assert.Equal(originalPeer, offered.AssignedEmployeeId);
        Assert.Equal(originalInitiator, target.AssignedEmployeeId);
        Assert.Equal(Now.AddDays(1), offered.StartsAtUtc);
        Assert.Equal(Now.AddDays(2), target.StartsAtUtc);
        Assert.Equal(ShiftStatus.Published, offered.Status);
        Assert.Equal(ShiftStatus.Published, target.Status);
        Assert.Throws<ConflictException>(() => swap.ManagerResponse(true, Now));
        Assert.Equal(originalPeer, offered.AssignedEmployeeId);
        Assert.Equal(originalInitiator, target.AssignedEmployeeId);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void StartOfEitherShiftExpiresAPendingRequest_EvenExactlyAtTheBoundary(bool offeredStartsFirst)
    {
        var firstStart = Now.AddHours(1);
        var laterStart = Now.AddHours(6);
        var offered = Published(offeredStartsFirst ? firstStart : laterStart);
        var target = Published(offeredStartsFirst ? laterStart : firstStart);
        var swap = ShiftSwap.Create(offered, target, Now);
        swap.PeerResponse(true, firstStart.AddTicks(-1));
        Assert.Equal(SwapStatus.PendingManager, swap.EffectiveStatus(firstStart.AddTicks(-1)));
        Assert.Equal(SwapStatus.Expired, swap.EffectiveStatus(firstStart));
        Assert.Throws<ConflictException>(() => swap.ManagerResponse(true, firstStart));
    }

    [Fact]
    public void ReassignmentMakesTheOriginalProposalObsolete_EvenIfTheOriginalAssigneeReturns()
    {
        var offered = Published(Now.AddDays(1));
        var target = Published(Now.AddDays(2));
        var originalPeer = target.AssignedEmployeeId;
        var swap = ShiftSwap.Create(offered, target, Now);
        target.UpdateSchedule(target.StartsAtUtc, target.EndsAtUtc, target.RequiredPosition, Guid.NewGuid(), null);
        target.UpdateSchedule(target.StartsAtUtc, target.EndsAtUtc, target.RequiredPosition, originalPeer, null);

        Assert.Equal(SwapStatus.Expired, swap.EffectiveStatus(Now));
        Assert.Throws<ConflictException>(() => swap.PeerResponse(true, Now));
        Assert.Equal(originalPeer, target.AssignedEmployeeId);
    }

    [Fact]
    public void CannotProposeADraftStartedShiftOrExchangeWithOneself()
    {
        var offered = Published(Now.AddDays(1));
        var draft = Shift.Create(Guid.NewGuid(), Now.AddDays(2), Now.AddDays(2).AddHours(6), Position.Barista, Guid.NewGuid());
        var started = Published(Now);
        var anotherOwnShift = Published(Now.AddDays(2), offered.AssignedEmployeeId);

        Assert.ThrowsAny<DomainException>(() => ShiftSwap.Create(draft, offered, Now));
        Assert.ThrowsAny<DomainException>(() => ShiftSwap.Create(offered, draft, Now));
        Assert.ThrowsAny<DomainException>(() => ShiftSwap.Create(offered, started, Now));
        Assert.ThrowsAny<DomainException>(() => ShiftSwap.Create(offered, anotherOwnShift, Now));
    }

    [Fact]
    public void CommentEditAloneKeepsConsentValid()
    {
        var offered = Published(Now.AddDays(1));
        var target = Published(Now.AddDays(2));
        var swap = ShiftSwap.Create(offered, target, Now);
        swap.PeerResponse(true, Now);

        offered.UpdateSchedule(offered.StartsAtUtc, offered.EndsAtUtc, offered.RequiredPosition,
            offered.AssignedEmployeeId, "Вход со двора");
        swap.ManagerResponse(true, Now);
        Assert.Equal(SwapStatus.Approved, swap.Status);
        Assert.Equal("Вход со двора", offered.Notes);
    }

    private static Shift Published(DateTimeOffset start, Guid? assignee = null)
    {
        var shift = Shift.Create(Guid.NewGuid(), start, start.AddHours(6), Position.Barista, assignee ?? Guid.NewGuid());
        shift.Publish(Now);
        return shift;
    }
}
