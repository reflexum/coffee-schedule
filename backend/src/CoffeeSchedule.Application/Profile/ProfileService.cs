using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Exceptions;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;

namespace CoffeeSchedule.Application.Profile;

public sealed class ProfileService(
    IAppDbContext db,
    ICurrentUserService currentUser,
    IPasswordHasherService passwords)
{
    public async Task<ProfileResponse> GetAsync(CancellationToken cancellationToken) =>
        ToProfile(await CurrentEmployeeAsync(cancellationToken));

    public async Task<ProfileResponse> RenameAsync(RenameProfileRequest request, CancellationToken cancellationToken)
    {
        var employee = await CurrentEmployeeAsync(cancellationToken);
        employee.Rename(request.FullName);
        await db.SaveChangesAsync(cancellationToken);
        return ToProfile(employee);
    }

    public async Task<ProfileResponse> SetAvatarAsync(UploadAvatarRequest request, CancellationToken cancellationToken)
    {
        var employee = await CurrentEmployeeAsync(cancellationToken);
        employee.SetAvatar(EmployeeAvatar.Normalize(request.Image));
        await db.SaveChangesAsync(cancellationToken);
        return ToProfile(employee);
    }

    public async Task ChangePasswordAsync(string? currentPassword, string newPassword, CancellationToken cancellationToken)
    {
        var employee = await CurrentEmployeeAsync(cancellationToken);
        var originalHash = employee.PasswordHash;
        if (string.IsNullOrEmpty(currentPassword) || originalHash is null || !passwords.VerifyPassword(currentPassword, originalHash))
            throw new ValidationException([new ValidationFailure("CurrentPassword", "Неверный текущий пароль.")]);

        var newHash = passwords.HashPassword(newPassword);
        var changed = await db.Employees
            .Where(e => e.Id == employee.Id && e.IsActive && e.PasswordHash == originalHash)
            .ExecuteUpdateAsync(setters => setters.SetProperty(e => e.PasswordHash, newHash), cancellationToken);
        if (changed == 0)
            throw new ConflictException("Пароль уже изменился. Введите актуальный пароль.");
    }

    private async Task<Employee> CurrentEmployeeAsync(CancellationToken cancellationToken)
    {
        var id = currentUser.EmployeeId ?? throw new UnauthorizedException("Не удалось определить текущего сотрудника.");
        return await db.Employees.SingleOrDefaultAsync(e => e.Id == id && e.IsActive, cancellationToken)
            ?? throw new UnauthorizedException("Профиль сотрудника недоступен.");
    }

    private static ProfileResponse ToProfile(Employee employee) =>
        new(employee.Id, employee.FullName, employee.Position, EmployeeAvatar.ToDataUrl(employee.AvatarJpeg));
}
