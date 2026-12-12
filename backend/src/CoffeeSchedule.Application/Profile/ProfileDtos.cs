using CoffeeSchedule.Domain.Enums;
using FluentValidation;

namespace CoffeeSchedule.Application.Profile;

public sealed record ProfileShop(Guid Id, string Name, string Address);

public sealed record ProfileResponse(Guid EmployeeId, string FullName, Position Position, string? Avatar,
    EmployeeDocuments Documents, bool CanViewTimesheet, string Email, string Phone, Guid? PrimaryCoffeeShopId, IReadOnlyList<ProfileShop> Shops);

public enum MedicalStatus { Unknown, Valid, Expired }

public enum MedicalReminderKind { Expiring, Expired }

public record MedicalSummary(DateOnly? MedicalValidUntil, int? DaysLeft)
{
    internal const int ReminderDays = 14;

    public MedicalStatus MedicalStatus => DaysLeft switch
    {
        null => MedicalStatus.Unknown,
        < 0 => MedicalStatus.Expired,
        _ => MedicalStatus.Valid
    };

    public MedicalReminderKind? MedicalReminder => DaysLeft switch
    {
        < 0 => MedicalReminderKind.Expired,
        <= ReminderDays => MedicalReminderKind.Expiring,
        _ => null
    };

    internal static DateOnly LocalDate(DateTimeOffset instant, string? timeZoneId) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(instant, timeZoneId ?? TimeZoneInfo.Utc.Id).DateTime);

    internal static MedicalSummary For(DateOnly? until, DateTimeOffset instant, string? timeZoneId) =>
        new(until, until?.DayNumber - LocalDate(instant, timeZoneId).DayNumber);
}

public sealed record EmployeeDocuments(DateOnly? MedicalValidUntil, int? DaysLeft, string? CertificationLevel, DateOnly? LastDocumentCheck)
    : MedicalSummary(MedicalValidUntil, DaysLeft);

public sealed record UpdateDocumentsRequest(DateOnly? MedicalValidUntil, string? CertificationLevel, DateOnly? LastDocumentCheck);

public sealed record RenameProfileRequest(string FullName);

public sealed record ChangeProfilePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record UploadAvatarRequest(string Image);

public sealed class RenameProfileRequestValidator : AbstractValidator<RenameProfileRequest>
{
    public RenameProfileRequestValidator()
    {
        RuleFor(x => x.FullName)
            .NotEmpty().WithMessage("ФИО сотрудника обязательно.")
            .MaximumLength(200).WithMessage("ФИО сотрудника не должно превышать 200 символов.");
    }
}

public sealed class ChangeProfilePasswordRequestValidator : AbstractValidator<ChangeProfilePasswordRequest>
{
    public ChangeProfilePasswordRequestValidator()
    {
        RuleFor(x => x.CurrentPassword).NotEmpty().WithMessage("Введите текущий пароль.");
        RuleFor(x => x.NewPassword)
            .NotEmpty().WithMessage("Введите новый пароль.")
            .MinimumLength(8).WithMessage("Пароль должен содержать минимум 8 символов.");
    }
}
