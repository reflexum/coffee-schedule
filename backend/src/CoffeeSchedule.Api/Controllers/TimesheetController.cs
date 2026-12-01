using CoffeeSchedule.Application.Reports;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace CoffeeSchedule.Api.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/v1/reports/timesheet")]
public sealed class TimesheetController(TimesheetService reports) : ControllerBase
{
    [HttpGet("shops")]
    public async Task<ActionResult<IReadOnlyList<ReportShop>>> Shops(CancellationToken ct) =>
        Ok(await reports.ListShopsAsync(ct));

    [HttpGet]
    public async Task<ActionResult<Timesheet>> Get(
        [FromQuery, BindRequired] Guid coffeeShopId, [FromQuery, BindRequired] DateOnly from,
        [FromQuery, BindRequired] DateOnly to, CancellationToken ct) =>
        Ok(await reports.GetAsync(coffeeShopId, from, to, ct));

    [HttpGet("export")]
    public async Task<IActionResult> Export(
        [FromQuery, BindRequired] Guid coffeeShopId, [FromQuery, BindRequired] DateOnly from,
        [FromQuery, BindRequired] DateOnly to, CancellationToken ct)
    {
        var report = await reports.GetAsync(coffeeShopId, from, to, ct);
        return File(TimesheetCsv.Encode(report), "text/csv; charset=utf-8",
            $"timesheet-{coffeeShopId}-{from:yyyy-MM-dd}-{to:yyyy-MM-dd}.csv");
    }
}
