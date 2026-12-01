using CoffeeSchedule.Api.Filters;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace CoffeeSchedule.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1")]
public sealed class ShiftsController(
    ShiftService shiftService,
    ShiftAssignmentService assignments,
    ICurrentUserService currentUserService) : ControllerBase
{
    [ScheduleResponse]
    [HttpGet("shops/{shopId:guid}/shifts")]
    public async Task<IActionResult> GetShopSchedule(
        Guid shopId,
        [FromQuery] DateTimeOffset from,
        [FromQuery] DateTimeOffset to,
        [FromQuery] ShiftStatus? status,
        [FromQuery] bool compact,
        CancellationToken cancellationToken)
    {
        var canViewDrafts = currentUserService.Position is Position.Manager or Position.ShiftLead;
        Guid? reader = canViewDrafts ? null : currentUserService.EmployeeId
            ?? throw new UnauthorizedException("Не удалось определить текущего сотрудника.");

        if (compact)
            return Ok(await shiftService.GetShopCalendarAsync(shopId, from, to, status, reader, cancellationToken));
        var shifts = await shiftService.GetShopScheduleAsync(shopId, from, to, status, reader, cancellationToken);
        return Ok(shifts);
    }

    [HttpGet("shops/{shopId:guid}/assignment-candidates")]
    [Authorize(Roles = $"{nameof(Position.Manager)},{nameof(Position.ShiftLead)}")]
    public async Task<ActionResult<IReadOnlyList<AssignmentCandidateResponse>>> GetAssignmentCandidates(
        Guid shopId,
        [FromQuery, BindRequired] DateTimeOffset startsAt,
        [FromQuery, BindRequired] DateTimeOffset endsAt,
        [FromQuery, BindRequired] Position requiredPosition,
        [FromQuery] Guid? excludeShiftId,
        CancellationToken cancellationToken)
    {
        var candidates = await assignments.GetCandidatesAsync(shopId, startsAt, endsAt, requiredPosition, excludeShiftId, cancellationToken);
        return Ok(candidates);
    }

    [HttpPost("shifts")]
    [Authorize(Roles = $"{nameof(Position.Manager)},{nameof(Position.ShiftLead)}")]
    public async Task<ActionResult<ShiftResponse>> Create(
        [FromBody] CreateShiftRequest request,
        CancellationToken cancellationToken)
    {
        var shift = await shiftService.CreateAsync(request, cancellationToken);
        return Created($"/api/v1/shifts/{shift.Id}", shift);
    }

    [HttpPut("shifts/{shiftId:guid}")]
    [Authorize(Roles = $"{nameof(Position.Manager)},{nameof(Position.ShiftLead)}")]
    public async Task<ActionResult<ShiftResponse>> Update(
        Guid shiftId,
        [FromBody] UpdateShiftRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await shiftService.UpdateAsync(shiftId, request, cancellationToken);
        return Ok(updated);
    }

    [HttpPost("shifts/{shiftId:guid}/publish")]
    [Authorize(Roles = $"{nameof(Position.Manager)},{nameof(Position.ShiftLead)}")]
    public async Task<ActionResult<ShiftResponse>> Publish(
        Guid shiftId,
        CancellationToken cancellationToken)
    {
        var published = await shiftService.PublishAsync(shiftId, cancellationToken);
        return Ok(published);
    }

    [HttpPost("shops/{shopId:guid}/schedule/publish")]
    [Authorize(Roles = $"{nameof(Position.Manager)},{nameof(Position.ShiftLead)}")]
    public async Task<ActionResult<PublishScheduleResponse>> PublishShopSchedule(
        Guid shopId,
        [FromBody] PublishScheduleRequest request,
        CancellationToken cancellationToken)
    {
        var result = await shiftService.PublishShopScheduleAsync(shopId, request, cancellationToken);
        return Ok(result);
    }

    [HttpPost("shifts/{shiftId:guid}/cancel")]
    [Authorize(Roles = $"{nameof(Position.Manager)},{nameof(Position.ShiftLead)}")]
    public async Task<ActionResult<ShiftResponse>> Cancel(
        Guid shiftId,
        CancellationToken cancellationToken)
    {
        var cancelled = await shiftService.CancelAsync(shiftId, cancellationToken);
        return Ok(cancelled);
    }
}
