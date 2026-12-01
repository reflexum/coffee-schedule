using System.Data;
using System.Globalization;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Npgsql;

namespace CoffeeSchedule.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options, ICurrentUserService? user = null,
    ShiftCorrectionContext? correction = null, TimeProvider? clock = null)
    : DbContext(options), IAppDbContext
{
    public DbSet<CoffeeShop> CoffeeShops => Set<CoffeeShop>();

    public DbSet<Employee> Employees => Set<Employee>();

    public DbSet<EmployeeShopAccess> EmployeeShopAccesses => Set<EmployeeShopAccess>();

    public DbSet<EmployeeNotification> Notifications => Set<EmployeeNotification>();

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder) =>
        optionsBuilder.AddInterceptors(new ShiftAuditInterceptor(user, correction, clock ?? TimeProvider.System));

    public DbSet<ShiftChangeLog> ShiftChangeLogs => Set<ShiftChangeLog>();

    public DbSet<Shift> Shifts => Set<Shift>();

    public DbSet<ShiftSwap> ShiftSwaps => Set<ShiftSwap>();

    public async Task<T> InSwapTransactionAsync<T>(Func<Task<T>> action, bool deferOverlaps, CancellationToken cancellationToken)
    {
        await using var transaction = await Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        try
        {
            // Validate both replacement assignments together, including swaps of simultaneous shifts.
            if (deferOverlaps && Database.IsNpgsql())
            {
                await Database.ExecuteSqlRawAsync("SET CONSTRAINTS ex_shifts_employee_overlap DEFERRED", cancellationToken);
            }

            var result = await action();
            await SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return result;
        }
        catch (Exception ex) when (ex.GetBaseException() is PostgresException
        { SqlState: PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.DeadlockDetected } or
            PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation, ConstraintName: "ex_shifts_employee_overlap" })
        {
            throw new ConflictException("Расписание изменилось одновременно с обработкой заявки. Обновите обмены.");
        }
        catch (DbUpdateException ex) when (ex.GetBaseException() is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ux_pending_swap_pair" })
        {
            throw new ConflictException("Заявка на обмен этими сменами уже отправлена.");
        }
    }

    public DbSet<ShiftPreference> ShiftPreferences => Set<ShiftPreference>();

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                throw new ConflictException("Запись изменилась в другом запросе. Обновите расписание.");
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.ExclusionViolation, ConstraintName: "ex_shifts_employee_overlap" })
            {
                throw new ConflictException("Сотрудник уже назначен на пересекающуюся смену. Обновите список сотрудников.");
            }
            catch (Exception ex) when (attempt == 0 && Database.CurrentTransaction is null &&
                ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.DeadlockDetected } &&
                ChangeTracker.Entries<Shift>().Any(e => e.State is EntityState.Added or EntityState.Modified))
            {
                // Simultaneous GiST exclusion checks can deadlock. PostgreSQL rolled back
                // this save, so retry once to check against the winning transaction.
            }
        }
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        if (Database.ProviderName == "Microsoft.EntityFrameworkCore.Sqlite")
        {
            ApplySqliteDateTimeOffsetConverters(modelBuilder);
        }
    }

    private static void ApplySqliteDateTimeOffsetConverters(ModelBuilder modelBuilder)
    {
        var converter = new ValueConverter<DateTimeOffset, string>(
            v => v.UtcDateTime.ToString("O", CultureInfo.InvariantCulture),
            v => DateTimeOffset.Parse(v, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal));

        var nullableConverter = new ValueConverter<DateTimeOffset?, string?>(
            v => v.HasValue ? v.Value.UtcDateTime.ToString("O", CultureInfo.InvariantCulture) : null,
            v => string.IsNullOrEmpty(v)
                ? null
                : DateTimeOffset.Parse(v, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal));

        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.ClrType == typeof(DateTimeOffset))
                {
                    property.SetValueConverter(converter);
                }
                else if (property.ClrType == typeof(DateTimeOffset?))
                {
                    property.SetValueConverter(nullableConverter);
                }
            }
        }
    }
}
