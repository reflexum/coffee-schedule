using CoffeeSchedule.Domain.Enums;
using FluentValidation;
using System.Text.Json.Serialization;

namespace CoffeeSchedule.Application.Swaps;

public sealed record CreateSwapRequest(Guid OfferedShiftId, Guid TargetShiftId);
public sealed record PeerResponseRequest([property: JsonRequired] bool Accept);

public sealed record SwapShiftResponse(Guid Id, Guid CoffeeShopId, string CoffeeShopName, string TimeZoneId,
    DateTimeOffset StartsAtUtc, DateTimeOffset EndsAtUtc, Guid EmployeeId, string EmployeeName);

public sealed record SwapResponse(Guid Id, SwapStatus Status, DateTimeOffset CreatedAtUtc,
    SwapShiftResponse OfferedShift, SwapShiftResponse TargetShift,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Warnings = null);

public sealed class CreateSwapRequestValidator : AbstractValidator<CreateSwapRequest>
{
    public CreateSwapRequestValidator()
    {
        RuleFor(x => x.OfferedShiftId).NotEmpty().WithMessage("Выберите свою смену.");
        RuleFor(x => x.TargetShiftId).NotEmpty().WithMessage("Выберите смену коллеги.");
    }
}
