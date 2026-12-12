using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Reports;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Exceptions;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CoffeeSchedule.Application.Profile;

public sealed class ProfileService(
    IAppDbContext db,
    ICurrentUserService currentUser,
    IPasswordHasherService passwords,
    TimeProvider clock,
    IOptions<ReportSettings> reportSettings)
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
        return await db.Employees.Include(e => e.PrimaryCoffeeShop)
            .Include(e => e.ShopAccesses).ThenInclude(access => access.CoffeeShop)
            .SingleOrDefaultAsync(e => e.Id == id && e.IsActive, cancellationToken)
            ?? throw new UnauthorizedException("Профиль сотрудника недоступен.");
    }

    public async Task<EmployeeDocuments> GetDocumentsAsync(Guid employeeId, CancellationToken cancellationToken) =>
        Documents(await EmployeeWithShopAsync(employeeId, cancellationToken));

    public async Task<EmployeeDocuments> UpdateDocumentsAsync(Guid employeeId, UpdateDocumentsRequest request, CancellationToken cancellationToken)
    {
        var employee = await EmployeeWithShopAsync(employeeId, cancellationToken);
        var changedDeadline = employee.MedicalValidUntil != request.MedicalValidUntil;
        var today = MedicalSummary.LocalDate(clock.GetUtcNow(), employee.PrimaryCoffeeShop?.TimeZoneId);
        employee.UpdateDocuments(request.MedicalValidUntil, request.CertificationLevel, request.LastDocumentCheck, today);
        // A concurrent read of the previous deadline must be cleared even if this request loaded a null timestamp.
        if (changedDeadline)
            db.Employees.Entry(employee).Property(e => e.MedicalReminderReadAtUtc).IsModified = true;
        await db.SaveChangesAsync(cancellationToken);
        return Documents(employee);
    }

    private async Task<Employee> EmployeeWithShopAsync(Guid employeeId, CancellationToken cancellationToken) =>
        await db.Employees.Include(e => e.PrimaryCoffeeShop).SingleOrDefaultAsync(e => e.Id == employeeId, cancellationToken)
            ?? throw new NotFoundException("Сотрудник не найден.");

    private EmployeeDocuments Documents(Employee employee)
    {
        var summary = MedicalSummary.For(employee.MedicalValidUntil, clock.GetUtcNow(), employee.PrimaryCoffeeShop?.TimeZoneId);
        return new(summary.MedicalValidUntil, summary.DaysLeft, employee.CertificationLevel, employee.LastDocumentCheck);
    }

    private ProfileResponse ToProfile(Employee employee) =>
        new(employee.Id, employee.FullName, employee.Position, EmployeeAvatar.ToDataUrl(employee.AvatarJpeg), Documents(employee),
            reportSettings.Value.CanRead(employee.Id, employee.Position), employee.Email, employee.Phone, employee.PrimaryCoffeeShopId,
            employee.ShopAccesses.Select(access => access.CoffeeShop)
                .OrderByDescending(shop => shop.Id == employee.PrimaryCoffeeShopId).ThenBy(shop => shop.Name)
                .Select(shop => new ProfileShop(shop.Id, shop.Name, shop.Address)).ToList());
}
