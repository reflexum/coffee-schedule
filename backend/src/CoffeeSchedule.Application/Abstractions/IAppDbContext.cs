using CoffeeSchedule.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace CoffeeSchedule.Application.Abstractions;

public interface IAppDbContext
{
    DbSet<CoffeeShop> CoffeeShops { get; }

    DbSet<Employee> Employees { get; }

    DbSet<EmployeeShopAccess> EmployeeShopAccesses { get; }

    DbSet<EmployeeNotification> Notifications { get; }

    DbSet<ShiftChangeLog> ShiftChangeLogs { get; }

    DbSet<Shift> Shifts { get; }

    DbSet<ShiftSwap> ShiftSwaps { get; }

    Task<T> InSwapTransactionAsync<T>(Func<Task<T>> action, bool deferOverlaps, CancellationToken cancellationToken);

    DbSet<ShiftPreference> ShiftPreferences { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
