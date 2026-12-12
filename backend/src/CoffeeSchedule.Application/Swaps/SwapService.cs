using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Notifications;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace CoffeeSchedule.Application.Swaps;

public sealed class SwapService(IAppDbContext db, TimeProvider clock, INotificationService notifications)
{
    private static readonly Position[] BaristaPositions = Enum.GetValues<Position>()
        .Where(required => Shift.IsPositionCompatible(Position.Barista, required)).ToArray();

    public async Task<int> PendingCountAsync(Guid actorId, CancellationToken ct)
    {
        var role = await ActiveRoleAsync(actorId, ct);
        var pending = role switch
        {
            Position.Manager => db.ShiftSwaps.Where(s => s.Status == SwapStatus.PendingManager),
            Position.Barista => db.ShiftSwaps.Where(s => s.Status == SwapStatus.PendingPeer && s.PeerId == actorId),
            _ => throw new ForbiddenException("Обмены доступны бариста и управляющему.")
        };
        // Match ShiftSwap.EffectiveStatus without loading the team's history on every screen.
        var now = clock.GetUtcNow();
        return await pending.CountAsync(s => s.OfferedStartUtc > now && s.TargetStartUtc > now &&
            s.OfferedVersion == s.OfferedShift.AssignmentVersion && s.TargetVersion == s.TargetShift.AssignmentVersion, ct);
    }

    public async Task<IReadOnlyList<SwapResponse>> ListAsync(Guid actorId, CancellationToken ct)
    {
        var role = await ActiveRoleAsync(actorId, ct);
        var visible = role switch
        {
            Position.Manager => db.ShiftSwaps.Where(s => s.PeerAcceptedAtUtc != null),
            Position.Barista => db.ShiftSwaps.Where(s => s.RequesterId == actorId || s.PeerId == actorId),
            _ => throw new ForbiddenException("Обмены доступны бариста и управляющему.")
        };
        var rows = await WithParticipants(visible.AsNoTracking().OrderByDescending(s => s.CreatedAtUtc).ThenBy(s => s.Id))
            .ToListAsync(ct);
        var now = clock.GetUtcNow();
        return rows.Select(row => row.Response(now, role == Position.Manager && row.Swap.EffectiveStatus(now) == SwapStatus.PendingManager)).ToList();
    }

    public async Task<IReadOnlyList<SwapShiftResponse>> OptionsAsync(Guid actorId, Guid targetId, CancellationToken ct)
    {
        await RequireRoleAsync(actorId, Position.Barista, ct);
        var target = await VisibleTarget(actorId, targetId).AsNoTracking().FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Смена коллеги не найдена в доступном графике.");

        return await EligibleOffers(actorId, target, clock.GetUtcNow()).AsNoTracking()
            .Where(s => !db.ShiftSwaps.Any(swap => swap.OfferedShiftId == s.Id && swap.TargetShiftId == targetId &&
                swap.OfferedVersion == s.AssignmentVersion && swap.TargetVersion == target.AssignmentVersion &&
                (swap.Status == SwapStatus.PendingPeer || swap.Status == SwapStatus.PendingManager)))
            .OrderBy(s => s.StartsAtUtc).ThenBy(s => s.Id)
            .Select(s => new SwapShiftResponse(s.Id, s.CoffeeShopId, s.CoffeeShop.Name, s.CoffeeShop.TimeZoneId,
                s.StartsAtUtc, s.EndsAtUtc, actorId, s.AssignedEmployee!.FullName)).ToListAsync(ct);
    }

    public Task<SwapResponse> CreateAsync(Guid actorId, CreateSwapRequest request, CancellationToken ct) =>
        db.InSwapTransactionAsync(async () =>
        {
            await RequireRoleAsync(actorId, Position.Barista, ct);
            var target = await WithNames(VisibleTarget(actorId, request.TargetShiftId)).FirstOrDefaultAsync(ct)
                ?? throw new NotFoundException("Смена коллеги не найдена в доступном графике.");
            var offered = await WithNames(db.Shifts.Where(s => s.Id == request.OfferedShiftId && s.AssignedEmployeeId == actorId))
                .FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Ваша смена не найдена.");
            var now = clock.GetUtcNow();
            var swap = ShiftSwap.Create(offered.Shift, target.Shift, now);
            await RequireEligibleAsync(swap, now, ct);
            db.ShiftSwaps.Add(swap);
            return new SwapView(swap, offered.Name, target.Name).Response(now);
        }, deferOverlaps: false, ct);

    public Task<SwapResponse> PeerResponseAsync(Guid actorId, Guid id, bool accept, CancellationToken ct) =>
        db.InSwapTransactionAsync(async () =>
        {
            await RequireRoleAsync(actorId, Position.Barista, ct);
            var row = await WithParticipants(db.ShiftSwaps.Where(s => s.Id == id && (s.PeerId == actorId || s.RequesterId == actorId)))
                .SingleOrDefaultAsync(ct) ?? throw new NotFoundException("Заявка не найдена.");
            if (row.Swap.PeerId != actorId)
            {
                throw new ForbiddenException("Ответить может только бариста, которому предложили обмен.");
            }

            var now = clock.GetUtcNow();
            row.Swap.PeerResponse(accept, now);
            if (accept)
            {
                await RequireEligibleAsync(row.Swap, now, ct);
            }
            else
            {
                notifications.SwapDecided(row.Swap);
            }
            return row.Response(now);
        }, deferOverlaps: false, ct);

    public Task<SwapResponse> ManagerResponseAsync(Guid actorId, Guid id, bool approve, CancellationToken ct) =>
        db.InSwapTransactionAsync(async () =>
        {
            await RequireRoleAsync(actorId, Position.Manager, ct);
            var row = await WithParticipants(db.ShiftSwaps.Where(s => s.Id == id && s.PeerAcceptedAtUtc != null))
                .SingleOrDefaultAsync(ct) ?? throw new NotFoundException("Заявка не передана управляющему.");
            var now = clock.GetUtcNow();
            if (approve)
            {
                await RequireEligibleAsync(row.Swap, now, ct);
            }
            row.Swap.ManagerResponse(approve, now);
            notifications.SwapDecided(row.Swap);
            return row.Response(now, approve);
        }, deferOverlaps: approve, ct);

    private IQueryable<Shift> VisibleTarget(Guid actorId, Guid targetId) =>
        db.Shifts.Where(s => s.Id == targetId && s.Status == ShiftStatus.Published &&
            db.EmployeeShopAccesses.Any(a => a.EmployeeId == actorId && a.CoffeeShopId == s.CoffeeShopId));

    private IQueryable<Shift> EligibleOffers(Guid requesterId, Shift target, DateTimeOffset now)
    {
        if (target.Status != ShiftStatus.Published || target.StartsAtUtc <= now ||
            target.AssignedEmployeeId is not Guid peerId || peerId == requesterId ||
            !Shift.IsPositionCompatible(Position.Barista, target.RequiredPosition))
        {
            return db.Shifts.Where(s => false);
        }

        var accesses = db.EmployeeShopAccesses.Where(a => a.Employee.IsActive && a.Employee.Position == Position.Barista);
        var otherShifts = db.Shifts.Where(s => s.Status != ShiftStatus.Cancelled && s.Id != target.Id);
        return db.Shifts.Where(offered =>
            offered.AssignedEmployeeId == requesterId && offered.Status == ShiftStatus.Published && offered.StartsAtUtc > now &&
            BaristaPositions.Contains(offered.RequiredPosition) &&
            accesses.Any(a => a.EmployeeId == requesterId && a.CoffeeShopId == target.CoffeeShopId) &&
            accesses.Any(a => a.EmployeeId == peerId && a.CoffeeShopId == offered.CoffeeShopId) &&
            !otherShifts.Any(s => s.Id != offered.Id &&
                ((s.AssignedEmployeeId == requesterId && s.StartsAtUtc < target.EndsAtUtc && target.StartsAtUtc < s.EndsAtUtc) ||
                 (s.AssignedEmployeeId == peerId && s.StartsAtUtc < offered.EndsAtUtc && offered.StartsAtUtc < s.EndsAtUtc))));
    }

    private async Task RequireEligibleAsync(ShiftSwap swap, DateTimeOffset now, CancellationToken ct)
    {
        if (!await EligibleOffers(swap.RequesterId, swap.TargetShift, now).AnyAsync(s => s.Id == swap.OfferedShiftId, ct))
        {
            throw new ConflictException("Обмен недоступен. Проверьте время, занятость и закрепление обоих бариста за кофейнями.");
        }
    }

    private async Task<Position> ActiveRoleAsync(Guid id, CancellationToken ct) =>
        await db.Employees.Where(e => e.Id == id && e.IsActive).Select(e => (Position?)e.Position).SingleOrDefaultAsync(ct)
        ?? throw new ForbiddenException("Требуется активная учётная запись сотрудника.");

    private async Task RequireRoleAsync(Guid id, Position expected, CancellationToken ct)
    {
        if (await ActiveRoleAsync(id, ct) != expected)
        {
            throw new ForbiddenException("Недостаточно прав для этого действия.");
        }
    }

    private sealed record NamedShift(Shift Shift, string Name);

    private static IQueryable<NamedShift> WithNames(IQueryable<Shift> shifts) =>
        shifts.Include(s => s.CoffeeShop).Select(s => new NamedShift(s, s.AssignedEmployee!.FullName));

    private static IQueryable<SwapView> WithParticipants(IQueryable<ShiftSwap> swaps) =>
        swaps.Include(s => s.OfferedShift).ThenInclude(s => s.CoffeeShop)
            .Include(s => s.TargetShift).ThenInclude(s => s.CoffeeShop)
            .Select(s => new SwapView(s, s.Requester.FullName, s.Peer.FullName, s.Requester.MedicalValidUntil, s.Peer.MedicalValidUntil));

    private sealed record SwapView(ShiftSwap Swap, string RequesterName, string PeerName,
        DateOnly? RequesterMedicalUntil = null, DateOnly? PeerMedicalUntil = null)
    {
        public SwapResponse Response(DateTimeOffset now, bool includeWarnings = false) =>
            new(Swap.Id, Swap.EffectiveStatus(now), Swap.CreatedAtUtc,
                new(Swap.OfferedShiftId, Swap.OfferedShift.CoffeeShopId, Swap.OfferedShift.CoffeeShop.Name,
                    Swap.OfferedShift.CoffeeShop.TimeZoneId, Swap.OfferedStartUtc, Swap.OfferedEndUtc, Swap.RequesterId, RequesterName),
                new(Swap.TargetShiftId, Swap.TargetShift.CoffeeShopId, Swap.TargetShift.CoffeeShop.Name,
                    Swap.TargetShift.CoffeeShop.TimeZoneId, Swap.TargetStartUtc, Swap.TargetEndUtc, Swap.PeerId, PeerName),
                includeWarnings ? AssignmentWarnings() : null);

        private List<string>? AssignmentWarnings()
        {
            var warnings = new List<string>();
            if (RequesterMedicalUntil < ShiftAssignmentService.LastDayWorked(Swap.TargetEndUtc, Swap.TargetShift.CoffeeShop.TimeZoneId))
                warnings.Add($"На дату новой смены у сотрудника {RequesterName} просрочен медосмотр.");
            if (PeerMedicalUntil < ShiftAssignmentService.LastDayWorked(Swap.OfferedEndUtc, Swap.OfferedShift.CoffeeShop.TimeZoneId))
                warnings.Add($"На дату новой смены у сотрудника {PeerName} просрочен медосмотр.");
            return warnings.Count > 0 ? warnings : null;
        }
    }
}
