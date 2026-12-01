using CoffeeSchedule.Domain.Enums;

namespace CoffeeSchedule.Domain.Entities;

public sealed class EmployeeNotification
{
    public Guid Id { get; private init; } = Guid.NewGuid();
    public required Guid EmployeeId { get; init; }
    public required NotificationKind Kind { get; init; }
    public required string CoffeeShopName { get; init; }
    public required string TimeZoneId { get; init; }
    public required DateTimeOffset StartsAtUtc { get; init; }
    public required DateTimeOffset EndsAtUtc { get; init; }
    public required Position RequiredPosition { get; init; }
    public required DateTimeOffset CreatedAtUtc { get; init; }
    public DateTimeOffset? ReadAtUtc { get; private set; }
}
