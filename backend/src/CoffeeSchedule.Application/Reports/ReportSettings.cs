using CoffeeSchedule.Domain.Enums;

namespace CoffeeSchedule.Application.Reports;

public sealed class ReportSettings
{
    public Guid[] AdministratorEmployeeIds { get; set; } = [];

    public Dictionary<string, ShopTimeRules> Shops { get; set; } = new(StringComparer.OrdinalIgnoreCase);

    public bool CanRead(Guid employeeId, Position position) =>
        position == Position.Manager || AdministratorEmployeeIds.Contains(employeeId);
}

public sealed class ShopTimeRules
{
    public TimeOnly NightStart { get; set; } = new(22, 0);
    public TimeOnly NightEnd { get; set; } = new(6, 0);
    public HashSet<DateOnly> Holidays { get; set; } = [];
}
