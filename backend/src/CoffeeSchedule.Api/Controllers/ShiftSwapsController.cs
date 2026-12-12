using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Swaps;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CoffeeSchedule.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/shifts/swaps")]
public sealed class ShiftSwapsController(SwapService swaps, ICurrentUserService currentUser) : ControllerBase
{
    private Guid ActorId => currentUser.EmployeeId ?? throw new UnauthorizedException("Не удалось определить текущего сотрудника.");

    [HttpGet]
    [Authorize(Roles = $"{nameof(Position.Barista)},{nameof(Position.Manager)}")]
    public async Task<ActionResult<IReadOnlyList<SwapResponse>>> List(CancellationToken ct) =>
        Ok(await swaps.ListAsync(ActorId, ct));

    [HttpGet("pending-count")]
    [Authorize(Roles = $"{nameof(Position.Barista)},{nameof(Position.Manager)}")]
    public Task<int> PendingCount(CancellationToken ct) => swaps.PendingCountAsync(ActorId, ct);

    [HttpGet("options")]
    [Authorize(Roles = nameof(Position.Barista))]
    public async Task<ActionResult<IReadOnlyList<SwapShiftResponse>>> Options([FromQuery] Guid targetShiftId, CancellationToken ct) =>
        Ok(await swaps.OptionsAsync(ActorId, targetShiftId, ct));

    [HttpPost]
    [Authorize(Roles = nameof(Position.Barista))]
    public async Task<ActionResult<SwapResponse>> Create(CreateSwapRequest request, CancellationToken ct)
    {
        var swap = await swaps.CreateAsync(ActorId, request, ct);
        return StatusCode(StatusCodes.Status201Created, swap);
    }

    [HttpPut("{id:guid}/peer-response")]
    [Authorize(Roles = nameof(Position.Barista))]
    public async Task<ActionResult<SwapResponse>> PeerResponse(Guid id, PeerResponseRequest request, CancellationToken ct) =>
        Ok(await swaps.PeerResponseAsync(ActorId, id, request.Accept, ct));

    [HttpPut("{id:guid}/approve")]
    [Authorize(Roles = nameof(Position.Manager))]
    public async Task<ActionResult<SwapResponse>> Approve(Guid id, CancellationToken ct) =>
        Ok(await swaps.ManagerResponseAsync(ActorId, id, true, ct));

    [HttpPut("{id:guid}/reject")]
    [Authorize(Roles = nameof(Position.Manager))]
    public async Task<ActionResult<SwapResponse>> Reject(Guid id, CancellationToken ct) =>
        Ok(await swaps.ManagerResponseAsync(ActorId, id, false, ct));
}
