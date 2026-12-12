using System.Text.Json.Serialization;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Profile;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace CoffeeSchedule.Application.Notifications;

public sealed class InboxNotificationSender(IAppDbContext db) : INotificationSender
{
    public void Send(EmployeeNotification notification) => db.Notifications.Add(notification);
}

public sealed record NotificationResponse(Guid Id, NotificationKind Kind, string CoffeeShopName, string TimeZoneId,
    DateTimeOffset StartsAtUtc, DateTimeOffset EndsAtUtc, Position RequiredPosition, DateTimeOffset CreatedAtUtc, DateTimeOffset? ReadAtUtc);

public sealed record MedicalReminder(MedicalReminderKind Kind, DateOnly MedicalValidUntil, int DaysLeft, DateTimeOffset? ReadAtUtc);

public sealed record ReadMedicalReminderRequest([property: JsonRequired] MedicalReminderKind Kind, [property: JsonRequired] DateOnly MedicalValidUntil);

public sealed record NotificationPage(IReadOnlyList<NotificationResponse> Items, Guid? NextCursor, MedicalReminder? MedicalReminder,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? TeamMedicalCount);

public sealed class NotificationInbox(IAppDbContext db, ICurrentUserService currentUser, TimeProvider clock)
{
    private const int PageSize = 30;

    public async Task<NotificationPage> ListAsync(Guid? before, CancellationToken ct)
    {
        var query = Mine().AsNoTracking();
        if (before is Guid cursor)
        {
            var date = await query.Where(n => n.Id == cursor).Select(n => (DateTimeOffset?)n.CreatedAtUtc)
                .SingleOrDefaultAsync(ct) ?? throw new NotFoundException("Уведомление не найдено.");
            query = query.Where(n => n.CreatedAtUtc < date || (n.CreatedAtUtc == date && n.Id.CompareTo(cursor) < 0));
        }

        var rows = await query.OrderByDescending(n => n.CreatedAtUtc).ThenByDescending(n => n.Id).Take(PageSize + 1)
            .Select(n => new NotificationResponse(n.Id, n.Kind, n.CoffeeShopName, n.TimeZoneId,
                n.StartsAtUtc, n.EndsAtUtc, n.RequiredPosition, n.CreatedAtUtc, n.ReadAtUtc)).ToListAsync(ct);
        var state = before is null ? await StateAsync(ct) : null;
        var now = clock.GetUtcNow();
        int? teamCount = state?.Position == Position.Manager ? await TeamMedicalCountAsync(now, ct) : null;
        return new(rows.Take(PageSize).ToArray(), rows.Count > PageSize ? rows[PageSize - 1].Id : null, state?.ReminderAt(now), teamCount);
    }

    private async Task<int> TeamMedicalCountAsync(DateTimeOffset now, CancellationToken ct)
    {
        // A shop's local date can be one day ahead of UTC. Resolve the exact boundary per employee.
        var latest = DateOnly.FromDateTime(now.UtcDateTime).AddDays(MedicalSummary.ReminderDays + 1);
        var deadlines = await db.Employees.Where(e => e.IsActive && e.MedicalValidUntil <= latest)
            .Select(e => new { e.MedicalValidUntil, Zone = e.PrimaryCoffeeShop == null ? null : e.PrimaryCoffeeShop.TimeZoneId })
            .ToListAsync(ct);
        return deadlines.Count(e => MedicalSummary.For(e.MedicalValidUntil, now, e.Zone).MedicalReminder != null);
    }

    public async Task<bool> HasUnreadAsync(CancellationToken ct)
    {
        var state = await StateAsync(ct, checkUnread: true);
        return state?.HasUnreadNotifications == true || state?.ReminderAt(clock.GetUtcNow()) is { ReadAtUtc: null };
    }

    public async Task MarkReadAsync(Guid id, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var count = await Mine().Where(n => n.Id == id)
            .ExecuteUpdateAsync(set => set.SetProperty(n => n.ReadAtUtc, n => n.ReadAtUtc ?? now), ct);
        if (count == 0)
            throw new NotFoundException("Уведомление не найдено.");
    }

    public async Task MarkMedicalReadAsync(ReadMedicalReminderRequest request, CancellationToken ct)
    {
        const string changed = "Срок медосмотра изменился. Обновите уведомления.";
        var state = await StateAsync(ct);
        var now = clock.GetUtcNow();
        if (state?.ReminderAt(now) is not { } reminder
            || request.MedicalValidUntil != reminder.MedicalValidUntil || request.Kind != reminder.Kind)
            throw new ConflictException(changed);
        if (reminder.ReadAtUtc is not null)
            return;

        // Keep the first read when two devices acknowledge the same reminder at once.
        var count = await Owner().Where(e => e.MedicalValidUntil == request.MedicalValidUntil)
            .ExecuteUpdateAsync(set => set.SetProperty(e => e.MedicalReminderReadAtUtc,
                e => e.MedicalReminderReadAtUtc == state.MedicalReadAtUtc ? now : e.MedicalReminderReadAtUtc), ct);
        if (count == 0)
            throw new ConflictException(changed);
    }

    private IQueryable<Employee> Owner()
    {
        var me = currentUser.EmployeeId ?? throw new UnauthorizedException("Не удалось определить текущего сотрудника.");
        return db.Employees.Where(e => e.Id == me && e.IsActive);
    }

    private IQueryable<EmployeeNotification> Mine()
    {
        var owner = Owner();
        return db.Notifications.Where(n => owner.Any(e => e.Id == n.EmployeeId));
    }

    private Task<InboxState?> StateAsync(CancellationToken ct, bool checkUnread = false) =>
        Owner().Select(e => new InboxState(e.Position, e.MedicalValidUntil, e.MedicalReminderReadAtUtc,
                e.PrimaryCoffeeShop == null ? null : e.PrimaryCoffeeShop.TimeZoneId,
                checkUnread && db.Notifications.Any(n => n.EmployeeId == e.Id && n.ReadAtUtc == null)))
            .SingleOrDefaultAsync(ct);

    private sealed record InboxState(Position Position, DateOnly? Until, DateTimeOffset? MedicalReadAtUtc, string? TimeZoneId, bool HasUnreadNotifications)
    {
        public MedicalReminder? ReminderAt(DateTimeOffset now)
        {
            if (Until is not { } until)
                return null;
            var medical = MedicalSummary.For(until, now, TimeZoneId);
            if (medical.MedicalReminder is not { } kind || medical.DaysLeft is not { } days)
                return null;

            var wasRead = MedicalReadAtUtc is { } readAt && MedicalSummary.For(until, readAt, TimeZoneId).MedicalReminder == kind;
            return new(kind, until, days, wasRead ? MedicalReadAtUtc : null);
        }
    }
}
