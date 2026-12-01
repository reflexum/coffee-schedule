using CoffeeSchedule.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CoffeeSchedule.Infrastructure.Persistence.Configurations;

internal sealed class ShiftSwapConfiguration : IEntityTypeConfiguration<ShiftSwap>
{
    public void Configure(EntityTypeBuilder<ShiftSwap> builder)
    {
        builder.ToTable("shift_swaps");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Status).HasConversion<string>().HasMaxLength(32).IsConcurrencyToken();
        builder.HasOne(s => s.OfferedShift).WithMany().HasForeignKey(s => s.OfferedShiftId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(s => s.TargetShift).WithMany().HasForeignKey(s => s.TargetShiftId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(s => s.Requester).WithMany().HasForeignKey(s => s.RequesterId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(s => s.Peer).WithMany().HasForeignKey(s => s.PeerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(s => new { s.OfferedShiftId, s.TargetShiftId, s.OfferedVersion, s.TargetVersion })
            .IsUnique().HasDatabaseName("ux_pending_swap_pair")
            .HasFilter("\"Status\" IN ('PendingPeer', 'PendingManager')");
    }
}
