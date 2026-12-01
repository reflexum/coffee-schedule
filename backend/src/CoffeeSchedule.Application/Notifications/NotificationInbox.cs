using CoffeeSchedule.Application.Abstractions;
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

public sealed record NotificationPage(IReadOnlyList<NotificationResponse> Items, Guid? NextCursor);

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
        return new(rows.Take(PageSize).ToArray(), rows.Count > PageSize ? rows[PageSize - 1].Id : null);
    }

    public Task<bool> HasUnreadAsync(CancellationToken ct) => Mine().AnyAsync(n => n.ReadAtUtc == null, ct);

    public async Task MarkReadAsync(Guid id, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var count = await Mine().Where(n => n.Id == id)
            .ExecuteUpdateAsync(set => set.SetProperty(n => n.ReadAtUtc, n => n.ReadAtUtc ?? now), ct);
        if (count == 0)
            throw new NotFoundException("Уведомление не найдено.");
    }

    private IQueryable<EmployeeNotification> Mine()
    {
        var me = currentUser.EmployeeId ?? throw new UnauthorizedException("Не удалось определить текущего сотрудника.");
        return db.Notifications.Where(n => n.EmployeeId == me && db.Employees.Any(e => e.Id == me && e.IsActive));
    }
}
