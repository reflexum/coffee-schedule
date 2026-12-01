using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using FluentValidation;

namespace CoffeeSchedule.Application.Shifts;

public sealed record CorrectAttendanceRequest(DateTimeOffset ActualStartUtc, DateTimeOffset? ActualEndUtc, string Reason);

public sealed class CorrectAttendanceRequestValidator : AbstractValidator<CorrectAttendanceRequest>
{
    public CorrectAttendanceRequestValidator()
    {
        RuleFor(x => x.ActualStartUtc).NotEmpty();
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(500).WithMessage("Укажите причину длиной до 500 символов.");
    }
}

public sealed record AttendanceResponse(DateTimeOffset? ActualStartUtc, DateTimeOffset? ActualEndUtc, int LatenessMinutes)
{
    public static AttendanceResponse From(Shift shift) =>
        new(shift.ActualStartUtc, shift.ActualEndUtc, shift.LatenessMinutes);
}

public sealed record ShiftAuditState(Guid CoffeeShopId, DateTimeOffset StartsAtUtc, DateTimeOffset EndsAtUtc,
    Position RequiredPosition, Guid? AssignedEmployeeId, ShiftStatus Status, string? Notes,
    DateTimeOffset? ActualStartUtc, DateTimeOffset? ActualEndUtc, int LatenessMinutes, string? AssignedEmployeeName = null);

public sealed record ShiftHistoryResponse(Guid Id, Guid ShiftId, Guid? ActorId, string? ActorName,
    DateTimeOffset OccurredAtUtc, string Event, ShiftAuditState? Before, ShiftAuditState After, string? Reason);

public sealed class AttendanceSettings
{
    public int GraceMinutes { get; set; } = 5;
}

// Scoped to the command. The interceptor reads the reason in the same save as the attendance change.
public sealed class ShiftCorrectionContext
{
    public Guid? ShiftId { get; set; }
    public string? Reason { get; set; }
}
