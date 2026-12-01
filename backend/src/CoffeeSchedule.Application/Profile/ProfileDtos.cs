using CoffeeSchedule.Domain.Enums;
using FluentValidation;

namespace CoffeeSchedule.Application.Profile;

public sealed record ProfileResponse(Guid EmployeeId, string FullName, Position Position, string? Avatar, EmployeeDocuments Documents, bool CanViewTimesheet);

public enum MedicalStatus { Unknown, Valid, Expired }

public sealed record EmployeeDocuments(DateOnly? MedicalValidUntil, MedicalStatus MedicalStatus, string? CertificationLevel, DateOnly? LastDocumentCheck);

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
