using CoffeeSchedule.Application.Notifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CoffeeSchedule.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/notifications/my")]
public sealed class NotificationsController(NotificationInbox inbox) : ControllerBase
{
    [HttpGet]
    public Task<NotificationPage> List([FromQuery] Guid? before, CancellationToken ct) => inbox.ListAsync(before, ct);

    [HttpGet("unread")]
    public Task<bool> HasUnread(CancellationToken ct) => inbox.HasUnreadAsync(ct);

    [HttpPut("{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken ct)
    {
        await inbox.MarkReadAsync(id, ct);
        return NoContent();
    }

    [HttpPut("medical/read")]
    public async Task<IActionResult> MarkMedicalRead(ReadMedicalReminderRequest request, CancellationToken ct)
    {
        await inbox.MarkMedicalReadAsync(request, ct);
        return NoContent();
    }
}
