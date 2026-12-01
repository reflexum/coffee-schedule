using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;

namespace CoffeeSchedule.Tests.Domain;

public class ShiftTests
{
    [Theory]
    [InlineData(0, 0)]
    [InlineData(4, 0)]
    [InlineData(5, 5)]
    [InlineData(12, 12)]
    public void CheckIn_CalculatesLatenessAndProtectsTheWorkedShift(int minutes, int expected)
    {
        var start = DateTimeOffset.UtcNow;
        var employee = Guid.NewGuid();
        var shift = Shift.Create(Guid.NewGuid(), start, start.AddHours(8), Position.Barista, employee);
        shift.Publish();
        Assert.Throws<ConflictException>(() => shift.CheckIn(start.AddSeconds(-1), 5));
        Assert.Throws<ConflictException>(() => shift.CheckIn(start.AddHours(8), 5));
        shift.CheckIn(start.AddMinutes(minutes).AddSeconds(59), 5);
        Assert.Equal(expected, shift.LatenessMinutes);
        Assert.Throws<ConflictException>(() => shift.Cancel());
        Assert.Throws<ConflictException>(() => shift.UpdateSchedule(start.AddMinutes(1), shift.EndsAtUtc, Position.Barista, employee, null));
        Assert.Throws<ConflictException>(() => shift.UpdateSchedule(start, shift.EndsAtUtc.AddMinutes(1), Position.Barista, employee, null));
        Assert.Throws<ConflictException>(() => shift.UpdateSchedule(start, shift.EndsAtUtc, Position.Trainee, employee, null));
        Assert.Throws<ConflictException>(() => shift.UpdateSchedule(start, shift.EndsAtUtc, Position.Barista, Guid.NewGuid(), null));
        shift.UpdateSchedule(start, shift.EndsAtUtc, Position.Barista, employee, "Заметка");
        shift.CheckOut(start.AddHours(9));
        Assert.Equal(start.AddHours(9), shift.ActualEndUtc);
        Assert.Throws<DomainException>(() => shift.CorrectAttendance(start, start, start.AddHours(9), 5));
        Assert.Throws<DomainException>(() => shift.CorrectAttendance(start, start.AddHours(10), start.AddHours(9), 5));
    }

    [Fact]
    public void Create_ValidData_CreatesDraftShiftInUtc()
    {
        var shopId = Guid.NewGuid();
        var employeeId = Guid.NewGuid();
        var start = new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.FromHours(3));
        var end = new DateTimeOffset(2026, 12, 1, 17, 0, 0, TimeSpan.FromHours(3));

        var shift = Shift.Create(shopId, start, end, Position.Barista, employeeId, "  Утренняя смена  ");

        Assert.Equal(ShiftStatus.Draft, shift.Status);
        Assert.Equal(new DateTimeOffset(2026, 12, 1, 6, 0, 0, TimeSpan.Zero), shift.StartsAtUtc);
        Assert.Equal(new DateTimeOffset(2026, 12, 1, 14, 0, 0, TimeSpan.Zero), shift.EndsAtUtc);
        Assert.Equal("Утренняя смена", shift.Notes);
        Assert.Null(shift.PublishedAtUtc);
    }

    [Fact]
    public void Create_EndBeforeOrEqualStart_ThrowsDomainException()
    {
        var start = DateTimeOffset.UtcNow;

        var error = Assert.Throws<DomainException>(() =>
            Shift.Create(Guid.NewGuid(), start, start, Position.Barista));
        Assert.Contains("позже", error.Message);
        Assert.Throws<DomainException>(() =>
            Shift.Create(Guid.NewGuid(), start, start.AddHours(-1), Position.Barista));
    }

    [Fact]
    public void Create_AllowsExactly24Hours()
    {
        var start = DateTimeOffset.UtcNow;
        var shift = Shift.Create(Guid.NewGuid(), start, start.AddDays(1), Position.Barista);

        Assert.Equal(TimeSpan.FromDays(1), shift.EndsAtUtc - shift.StartsAtUtc);
    }

    [Fact]
    public void Create_Exceeds24Hours_ThrowsDomainException()
    {
        var start = DateTimeOffset.UtcNow;

        var error = Assert.Throws<DomainException>(() =>
            Shift.Create(Guid.NewGuid(), start, start.AddDays(1).AddTicks(1), Position.Barista));
        Assert.Contains("24 часа", error.Message);
    }

    [Fact]
    public void Publish_RequiresAssignedEmployeeAndNonCancelledStatus()
    {
        var start = DateTimeOffset.UtcNow.AddDays(1);
        var unassignedShift = Shift.Create(Guid.NewGuid(), start, start.AddHours(8), Position.Barista);

        var unassigned = Assert.Throws<DomainException>(() => unassignedShift.Publish());
        Assert.Contains("без назначенного сотрудника", unassigned.Message);

        unassignedShift.UpdateSchedule(start, start.AddHours(8), Position.Barista, Guid.NewGuid(), null);
        unassignedShift.Publish();

        Assert.Equal(ShiftStatus.Published, unassignedShift.Status);
        Assert.NotNull(unassignedShift.PublishedAtUtc);

        unassignedShift.Cancel();
        Assert.Equal(ShiftStatus.Cancelled, unassignedShift.Status);
        var cancelled = Assert.Throws<DomainException>(() => unassignedShift.Publish());
        Assert.Contains("отменённую", cancelled.Message);
    }

    [Fact]
    public void Create_RejectsEmptyShopAndEmployeeReferencesAndInvalidPosition()
    {
        var start = DateTimeOffset.UtcNow;
        var end = start.AddHours(8);
        var shop = Assert.Throws<DomainException>(() => Shift.Create(Guid.Empty, start, end, Position.Barista));
        Assert.Contains("кофейни", shop.Message);
        var employee = Assert.Throws<DomainException>(() => Shift.Create(Guid.NewGuid(), start, end, Position.Barista, Guid.Empty));
        Assert.Contains("сотрудника", employee.Message);
        var position = Assert.Throws<DomainException>(() => Shift.Create(Guid.NewGuid(), start, end, (Position)99));
        Assert.Contains("99", position.Message);
    }

    [Fact]
    public void Create_AcceptsTrimmed500CharacterNoteAndRejects501Characters()
    {
        var start = DateTimeOffset.UtcNow;
        var end = start.AddHours(8);
        var notes = new string('a', 500);
        var shift = Shift.Create(Guid.NewGuid(), start, end, Position.Barista, notes: " " + notes + " ");
        Assert.Equal(notes, shift.Notes);
        var error = Assert.Throws<DomainException>(() =>
            Shift.Create(Guid.NewGuid(), start, end, Position.Barista, notes: notes + "a"));
        Assert.Contains("500", error.Message);
    }

    [Fact]
    public void UpdateSchedule_AllowsReassignmentButRequiresAnEmployeeAfterPublication()
    {
        var start = DateTimeOffset.UtcNow;
        var end = start.AddHours(6);
        var shift = Shift.Create(Guid.NewGuid(), start, end, Position.Barista, Guid.NewGuid());
        shift.UpdateSchedule(start, end, Position.Barista, null, null);
        Assert.Null(shift.AssignedEmployeeId);
        shift.UpdateSchedule(start, end, Position.Barista, Guid.NewGuid(), null);
        shift.Publish();

        var replacement = Guid.NewGuid();
        shift.UpdateSchedule(start, end, Position.ShiftLead, replacement, "Замена");
        var error = Assert.Throws<DomainException>(() =>
            shift.UpdateSchedule(start, end, Position.Barista, null, null));
        Assert.Contains("снять сотрудника", error.Message);
        Assert.Equal(replacement, shift.AssignedEmployeeId);
        Assert.Equal(Position.ShiftLead, shift.RequiredPosition);
        Assert.Equal("Замена", shift.Notes);
    }

    [Fact]
    public void Cancel_PreventsSubsequentEditsAndCancellation()
    {
        var start = DateTimeOffset.UtcNow;
        var end = start.AddHours(8);
        var shift = Shift.Create(Guid.NewGuid(), start, end, Position.Barista);
        shift.Cancel();
        var edit = Assert.Throws<DomainException>(() =>
            shift.UpdateSchedule(start.AddHours(1), end, Position.Barista, null, null));
        Assert.Contains("редактировать", edit.Message);
        var secondCancel = Assert.Throws<DomainException>(() => shift.Cancel());
        Assert.Contains("уже отменена", secondCancel.Message);
        Assert.Equal(start, shift.StartsAtUtc);
    }

    [Fact]
    public void Lifecycle_RecordsActionTimesAndPreservesFirstPublicationOnRetry()
    {
        var created = new DateTimeOffset(2026, 12, 1, 8, 0, 0, TimeSpan.Zero);
        var start = created.AddDays(1);
        var end = start.AddHours(6);
        var shift = Shift.Create(Guid.NewGuid(), start, end, Position.Barista, createdAtUtc: created);
        Assert.Equal(created, shift.CreatedAtUtc);

        shift.UpdateSchedule(start, end, Position.Barista, Guid.NewGuid(), null, created.AddMinutes(1));
        Assert.Equal(created.AddMinutes(1), shift.UpdatedAtUtc);
        var draftVersion = shift.AssignmentVersion;
        shift.Publish(created.AddMinutes(2));
        Assert.Equal(draftVersion + 1, shift.AssignmentVersion);
        shift.Publish(created.AddMinutes(3));
        Assert.Equal(draftVersion + 1, shift.AssignmentVersion);
        Assert.Equal(created.AddMinutes(2), shift.PublishedAtUtc);
        Assert.Equal(shift.PublishedAtUtc, shift.UpdatedAtUtc);
        shift.Cancel(created.AddMinutes(4));
        Assert.Equal(created.AddMinutes(4), shift.UpdatedAtUtc);
        Assert.Equal(created.AddMinutes(2), shift.PublishedAtUtc);
    }

    [Theory]
    [InlineData(0, 0, Position.Barista, false, 0)]
    [InlineData(1, 0, Position.Barista, false, 1)]
    [InlineData(0, 1, Position.Barista, false, 1)]
    [InlineData(0, 0, Position.Trainee, false, 1)]
    [InlineData(0, 0, Position.Barista, true, 1)]
    public void AssignmentVersionTracksMaterialChangesAndTheirReversal(
        int startOffset, int endOffset, Position position, bool reassign, int expectedChanges)
    {
        var start = new DateTimeOffset(2030, 3, 5, 8, 0, 0, TimeSpan.Zero);
        var end = start.AddHours(6);
        var originalEmployee = Guid.NewGuid();
        var shift = Shift.Create(Guid.NewGuid(), start, end, Position.Barista, originalEmployee);
        shift.Publish();
        var initialVersion = shift.AssignmentVersion;

        shift.UpdateSchedule(start.AddHours(startOffset), end.AddHours(endOffset), position,
            reassign ? Guid.NewGuid() : originalEmployee, "Открытие");
        Assert.Equal(initialVersion + expectedChanges, shift.AssignmentVersion);
        shift.UpdateSchedule(start, end, Position.Barista, originalEmployee, null);
        Assert.Equal(initialVersion + 2 * expectedChanges, shift.AssignmentVersion);
        shift.Cancel();
        Assert.Equal(initialVersion + 2 * expectedChanges + 1, shift.AssignmentVersion);
    }

    [Fact]
    public void OverlapsWith_DistinguishesAdjacentFromOverlapping()
    {
        var start = new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);
        var end = new DateTimeOffset(2026, 12, 1, 17, 0, 0, TimeSpan.Zero);
        var shift = Shift.Create(Guid.NewGuid(), start, end, Position.Barista);

        Assert.False(shift.OverlapsWith(end, end.AddHours(4)));
        Assert.False(shift.OverlapsWith(start.AddHours(-4), start));
        Assert.True(shift.OverlapsWith(start.AddHours(7), end.AddHours(2)));
        Assert.True(shift.OverlapsWith(start.AddHours(2), end.AddHours(-2)));
    }

    [Theory]
    [InlineData(Position.Manager, Position.Trainee, true)]
    [InlineData(Position.ShiftLead, Position.Barista, true)]
    [InlineData(Position.Barista, Position.Barista, true)]
    [InlineData(Position.Trainee, Position.Barista, false)]
    [InlineData(Position.Barista, Position.Manager, false)]
    public void IsPositionCompatible_FollowsHierarchy(Position employeePos, Position requiredPos, bool expected)
    {
        Assert.Equal(expected, Shift.IsPositionCompatible(employeePos, requiredPos));
    }
}
