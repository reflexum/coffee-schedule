using CoffeeSchedule.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CoffeeSchedule.Infrastructure.Persistence.Configurations;

internal sealed class ShiftChangeLogConfiguration : IEntityTypeConfiguration<ShiftChangeLog>
{
    public void Configure(EntityTypeBuilder<ShiftChangeLog> builder)
    {
        builder.ToTable("shift_change_logs");
        builder.HasKey(x => x.Id);
        builder.HasOne<Shift>().WithMany().HasForeignKey(x => x.ShiftId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Actor).WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.ShiftId, x.OccurredAtUtc });
        builder.Property(x => x.Event).HasMaxLength(32);
        builder.Property(x => x.Reason).HasMaxLength(500);
        builder.Property(x => x.Before).HasColumnType("jsonb");
        builder.Property(x => x.After).HasColumnType("jsonb");
    }
}
