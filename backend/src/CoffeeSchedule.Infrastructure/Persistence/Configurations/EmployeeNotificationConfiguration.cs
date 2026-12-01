using CoffeeSchedule.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CoffeeSchedule.Infrastructure.Persistence.Configurations;

internal sealed class EmployeeNotificationConfiguration : IEntityTypeConfiguration<EmployeeNotification>
{
    public void Configure(EntityTypeBuilder<EmployeeNotification> builder)
    {
        builder.ToTable("employee_notifications");
        builder.HasKey(n => n.Id);
        builder.Property(n => n.Kind).HasConversion<string>().HasMaxLength(32);
        builder.Property(n => n.RequiredPosition).HasConversion<string>().HasMaxLength(32);
        builder.Property(n => n.CoffeeShopName).HasMaxLength(150);
        builder.Property(n => n.TimeZoneId).HasMaxLength(64);
        builder.HasOne<Employee>().WithMany().HasForeignKey(n => n.EmployeeId);
        builder.HasIndex(n => new { n.EmployeeId, n.CreatedAtUtc, n.Id });
    }
}
