using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CoffeeSchedule.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/shifts/{shiftId:guid}")]
public sealed class ShiftAttendanceController(ShiftAttendanceService attendance, ICurrentUserService user) : ControllerBase
{
    private Guid EmployeeId => user.EmployeeId ?? throw new UnauthorizedException("Не удалось определить сотрудника.");

    [HttpPost("check-in")]
    public Task<AttendanceResponse> CheckIn(Guid shiftId, CancellationToken ct) =>
        attendance.MarkAsync(shiftId, EmployeeId, true, ct);

    [HttpPost("check-out")]
    public Task<AttendanceResponse> CheckOut(Guid shiftId, CancellationToken ct) =>
        attendance.MarkAsync(shiftId, EmployeeId, false, ct);

    [HttpPut("attendance")]
    [Authorize(Roles = nameof(Position.Manager))]
    public Task<AttendanceResponse> Correct(Guid shiftId, CorrectAttendanceRequest request, CancellationToken ct) =>
        attendance.CorrectAsync(shiftId, request, ct);

    [HttpGet("history")]
    [Authorize(Roles = $"{nameof(Position.Manager)},{nameof(Position.ShiftLead)}")]
    public Task<IReadOnlyList<ShiftHistoryResponse>> History(Guid shiftId, CancellationToken ct) =>
        attendance.HistoryAsync(shiftId, ct);
}
