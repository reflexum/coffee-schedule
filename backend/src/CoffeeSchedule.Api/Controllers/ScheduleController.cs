using CoffeeSchedule.Api.Filters;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Schedule;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CoffeeSchedule.Api.Controllers;

[ScheduleResponse]
[ApiController]
[Authorize]
[Route("api/v1/schedule")]
public sealed class ScheduleController(
    ScheduleService scheduleService,
    ICurrentUserService currentUserService) : ControllerBase
{
    private Guid EmployeeId => currentUserService.EmployeeId
        ?? throw new UnauthorizedException("Не удалось определить текущего сотрудника.");

    [HttpGet("my/shops")]
    public async Task<ActionResult<IReadOnlyList<ScheduleShopResponse>>> GetMyShops(CancellationToken cancellationToken) =>
        Ok(await scheduleService.GetMyShopsAsync(EmployeeId, cancellationToken));

    [HttpGet("my")]
    public async Task<ActionResult<MyScheduleResponse>> GetMySchedule(
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        CancellationToken cancellationToken)
    {
        var schedule = await scheduleService.GetMyScheduleAsync(EmployeeId, from, to, cancellationToken);
        return Ok(schedule);
    }
}
