using CoffeeSchedule.Application.Profile;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CoffeeSchedule.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/profile/me")]
public sealed class ProfileController(ProfileService profile) : ControllerBase
{
    [HttpGet]
    public Task<ProfileResponse> Get(CancellationToken cancellationToken) =>
        profile.GetAsync(cancellationToken);

    [HttpPatch]
    public Task<ProfileResponse> Rename(RenameProfileRequest request, CancellationToken cancellationToken) =>
        profile.RenameAsync(request, cancellationToken);

    [HttpPut("password")]
    public async Task<IActionResult> ChangePassword(ChangeProfilePasswordRequest request, CancellationToken cancellationToken)
    {
        await profile.ChangePasswordAsync(request.CurrentPassword, request.NewPassword, cancellationToken);
        return NoContent();
    }

    [HttpPut("avatar")]
    [RequestSizeLimit(5 * 1024 * 1024)]
    public Task<ProfileResponse> SetAvatar(UploadAvatarRequest request, CancellationToken cancellationToken) =>
        profile.SetAvatarAsync(request, cancellationToken);
}
