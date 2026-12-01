namespace CoffeeSchedule.Domain.Entities;

public sealed class ShiftChangeLog
{
    public Guid Id { get; init; }
    public Guid ShiftId { get; init; }
    public Guid? ActorId { get; init; }
    public Employee? Actor { get; init; }
    public DateTimeOffset OccurredAtUtc { get; init; }
    public required string Event { get; init; }
    public string? Before { get; init; }
    public required string After { get; init; }
    public string? Reason { get; init; }
}
