using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Application.Swaps;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CoffeeSchedule.Tests.Api;

[Collection(nameof(PostgresFixture))]
public sealed class ShiftSwapEndpointsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Swaps = "/api/v1/shifts/swaps";
    private const string PendingCount = Swaps + "/pending-count";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly ApiTestWebApplicationFactory _factory = new(postgres);
    private readonly CoffeeShop _shore = CoffeeShop.Create("Берег", "Мира, 1", "Europe/Moscow", new(8, 0), new(22, 0));
    private readonly CoffeeShop _yard = CoffeeShop.Create("Двор", "Садовая, 9", "Asia/Yekaterinburg", new(8, 0), new(22, 0));
    private readonly DateTimeOffset _start = new(DateTime.UtcNow.Date.AddDays(10).AddHours(8), TimeSpan.Zero);
    private AsyncServiceScope _scope;
    private AppDbContext _db = null!;
    private Employee _anna = null!;
    private Employee _boris = null!;
    private HttpClient _applicant = null!;
    private HttpClient _peer = null!;
    private HttpClient _manager = null!;

    public async Task InitializeAsync()
    {
        _scope = _factory.Services.CreateAsyncScope();
        _db = _scope.ServiceProvider.GetRequiredService<AppDbContext>();
        _db.AddRange(_shore, _yard);
        _anna = AddEmployee("Анна", 1, Position.Barista, _shore);
        _boris = AddEmployee("Борис", 2, Position.Barista, _yard);
        _anna.GrantShopAccess(_yard.Id);
        _boris.GrantShopAccess(_shore.Id);
        var manager = AddEmployee("Мария", 3, Position.Manager, _shore);
        await _db.SaveChangesAsync();
        _applicant = ClientFor(_anna);
        _peer = ClientFor(_boris);
        _manager = ClientFor(manager);
    }

    public async Task DisposeAsync()
    {
        await _scope.DisposeAsync();
        await _factory.DisposeAsync();
    }

    [Fact]
    public async Task OverlappingPublishedShiftsInDifferentShops_CanExchangeOnlyAfterBothDecisions()
    {
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddHours(2));
        await _db.SaveChangesAsync();

        var options = await _applicant.GetFromJsonAsync<SwapShiftResponse[]>($"{Swaps}/options?targetShiftId={target.Id}", Json);
        Assert.Equal(offered.Id, Assert.Single(options!).Id);
        var swap = await Propose(offered, target);
        Assert.Equal(SwapStatus.PendingPeer, swap.Status);
        Assert.Equal(_shore.Name, swap.OfferedShift.CoffeeShopName);
        Assert.Equal(_yard.TimeZoneId, swap.TargetShift.TimeZoneId);
        Assert.Equal(swap.Id, Assert.Single(await List(_peer)).Id);
        Assert.Equal(0, await _applicant.GetFromJsonAsync<int>(PendingCount));
        Assert.Equal(1, await _peer.GetFromJsonAsync<int>(PendingCount));
        Assert.Equal(0, await _manager.GetFromJsonAsync<int>(PendingCount));

        await Respond(swap.Id, true);
        Assert.Equal(0, await _peer.GetFromJsonAsync<int>(PendingCount));
        Assert.Equal(1, await _manager.GetFromJsonAsync<int>(PendingCount));
        Assert.Equal(SwapStatus.PendingManager, Assert.Single(await List(_manager)).Status);
        await AssertAssigned(offered, _anna);
        await AssertAssigned(target, _boris);

        Assert.Empty(await _db.Notifications.AsNoTracking().ToListAsync());
        var decision = await _manager.PutAsync($"{Swaps}/{swap.Id}/approve", null);
        decision.EnsureSuccessStatusCode();
        Assert.Equal(SwapStatus.Approved, Assert.Single(await List(_applicant)).Status);
        Assert.Equal(SwapStatus.Approved, Assert.Single(await List(_peer)).Status);
        Assert.Equal(0, await _manager.GetFromJsonAsync<int>(PendingCount));
        await AssertAssigned(offered, _boris);
        await AssertAssigned(target, _anna);
        Assert.Equal(2, await _db.Shifts.CountAsync(shift => shift.Status == ShiftStatus.Published));
        var messages = await _db.Notifications.AsNoTracking().ToListAsync();
        Assert.Equal(2, messages.Count);
        Assert.All(messages, n => Assert.Equal(NotificationKind.SwapApproved, n.Kind));
        Assert.Equal(_yard.Name, Assert.Single(messages, n => n.EmployeeId == _anna.Id).CoffeeShopName);
        Assert.Equal(_shore.Name, Assert.Single(messages, n => n.EmployeeId == _boris.Id).CoffeeShopName);
        foreach (var shift in new[] { offered, target })
        {
            var history = await _manager.GetFromJsonAsync<ShiftHistoryResponse[]>($"/api/v1/shifts/{shift.Id}/history", Json);
            Assert.Equal(["Created", "Reassigned"], history!.Select(e => e.Event));
            Assert.Null(history![0].ActorId);
            Assert.Equal("Мария", history[1].ActorName);
        }
    }

    [Fact]
    public async Task OnlyManagerSeesMedicalWarningForNewAssignmentAndCanApprove()
    {
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddDays(1));
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        _anna.UpdateDocuments(today, null, null, today);
        await _db.SaveChangesAsync();
        var swap = await Propose(offered, target);
        await Respond(swap.Id, true);

        Assert.Null(Assert.Single(await List(_peer)).Warnings);
        Assert.Contains(_anna.FullName, Assert.Single(Assert.Single(await List(_manager)).Warnings!));
        var decision = await _manager.PutAsync($"{Swaps}/{swap.Id}/approve", null);
        decision.EnsureSuccessStatusCode();
        Assert.Contains(_anna.FullName, Assert.Single((await decision.Content.ReadFromJsonAsync<SwapResponse>(Json))!.Warnings!));
        Assert.Null(Assert.Single(await List(_applicant)).Warnings);
        await AssertAssigned(target, _anna);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task EitherReviewerCanReject_AndNoAssignmentChanges(bool peerRejects)
    {
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddDays(1));
        await _db.SaveChangesAsync();
        var swap = await Propose(offered, target);
        await Respond(swap.Id, !peerRejects);
        if (!peerRejects)
        {
            (await _manager.PutAsync($"{Swaps}/{swap.Id}/reject", null)).EnsureSuccessStatusCode();
        }
        Assert.Equal(SwapStatus.Rejected, Assert.Single(await List(_applicant)).Status);
        Assert.Equal(SwapStatus.Rejected, Assert.Single(await List(_peer)).Status);
        var repeatedDecision = await _manager.PutAsync($"{Swaps}/{swap.Id}/approve", null);
        Assert.Equal(peerRejects ? HttpStatusCode.NotFound : HttpStatusCode.Conflict, repeatedDecision.StatusCode);
        var messages = await _db.Notifications.AsNoTracking().ToListAsync();
        Assert.Equal(2, messages.Count);
        Assert.All(messages, n => Assert.Equal(NotificationKind.SwapRejected, n.Kind));
        Assert.Equal(_shore.Name, Assert.Single(messages, n => n.EmployeeId == _anna.Id).CoffeeShopName);
        Assert.Equal(_yard.Name, Assert.Single(messages, n => n.EmployeeId == _boris.Id).CoffeeShopName);
        await AssertAssigned(offered, _anna);
        await AssertAssigned(target, _boris);
    }

    [Fact]
    public async Task DecisionsAreRestrictedToTheRecipientAndManager_OtherBaristasCannotSeeTheRequest()
    {
        var stranger = AddEmployee("Вера", 4, Position.Barista, _shore);
        var lead = AddEmployee("Елена", 5, Position.ShiftLead, _shore);
        var trainee = AddEmployee("Лев", 6, Position.Trainee, _yard);
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddDays(1));
        await _db.SaveChangesAsync();
        using var outsider = ClientFor(stranger);
        using var shiftLead = ClientFor(lead);
        using var intern = ClientFor(trainee);
        using var guest = _factory.CreateClient();
        var swap = await Propose(offered, target);

        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync(Swaps)).StatusCode);
        Assert.Empty(await List(outsider));
        Assert.Equal(0, await outsider.GetFromJsonAsync<int>(PendingCount));
        Assert.Equal(HttpStatusCode.Forbidden, (await shiftLead.GetAsync(PendingCount)).StatusCode);
        Assert.Empty(await List(_manager));
        Assert.Equal(HttpStatusCode.Forbidden, (await shiftLead.GetAsync(Swaps)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await intern.GetAsync(Swaps)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _applicant.PutAsJsonAsync($"{Swaps}/{swap.Id}/peer-response", new { accept = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await outsider.PutAsJsonAsync($"{Swaps}/{swap.Id}/peer-response", new { accept = true })).StatusCode);
        Assert.Equal(SwapStatus.PendingPeer, Assert.Single(await List(_peer)).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await _manager.PutAsync($"{Swaps}/{swap.Id}/approve", null)).StatusCode);
        await Respond(swap.Id, true);
        Assert.Equal(HttpStatusCode.Forbidden, (await _peer.PutAsync($"{Swaps}/{swap.Id}/approve", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await shiftLead.PutAsync($"{Swaps}/{swap.Id}/approve", null)).StatusCode);
        Assert.Equal(SwapStatus.PendingManager, Assert.Single(await List(_manager)).Status);
        await AssertAssigned(offered, _anna);
        await AssertAssigned(target, _boris);
    }

    [Fact]
    public async Task ReceivingBaristaMustHaveAccessToOfferedShop()
    {
        _boris.RevokeShopAccess(_shore.Id);
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddDays(1));
        await _db.SaveChangesAsync();
        var options = await _applicant.GetFromJsonAsync<SwapShiftResponse[]>($"{Swaps}/options?targetShiftId={target.Id}", Json);
        Assert.Empty(options!);
        var response = await _applicant.PostAsJsonAsync(Swaps, new CreateSwapRequest(offered.Id, target.Id));
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Empty(await List(_peer));
    }

    [Fact]
    public async Task OptionsIncludeOnlyTheRequestersEligibleShifts()
    {
        var eligible = AddShift(_anna, _shore, _start);
        var draft = AddShift(_anna, _shore, _start.AddDays(1), published: false);
        var past = AddShift(_anna, _shore, _start.AddDays(-12));
        var target = AddShift(_boris, _yard, _start.AddDays(2));
        var blocked = AddShift(_anna, _shore, _start.AddDays(3));
        AddShift(_boris, _yard, blocked.StartsAtUtc.AddHours(3), published: false);
        await _db.SaveChangesAsync();

        var options = await _applicant.GetFromJsonAsync<SwapShiftResponse[]>($"{Swaps}/options?targetShiftId={target.Id}", Json);
        Assert.Equal(eligible.Id, Assert.Single(options!).Id);
        foreach (var unavailable in new[] { draft, past, blocked })
        {
            var response = await _applicant.PostAsJsonAsync(Swaps, new CreateSwapRequest(unavailable.Id, target.Id));
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        }
        Assert.Empty(await List(_applicant));
    }

    [Fact]
    public async Task NoOneCanOfferSomeoneElsesShift_OrExchangeWithAnInactiveEmployee()
    {
        var vera = AddEmployee("Вера", 4, Position.Barista, _shore);
        vera.GrantShopAccess(_yard.Id);
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddDays(1));
        await _db.SaveChangesAsync();
        var proposal = new CreateSwapRequest(offered.Id, target.Id);
        using var outsider = ClientFor(vera);
        var forged = await outsider.PostAsJsonAsync(Swaps, proposal);
        Assert.Equal(HttpStatusCode.NotFound, forged.StatusCode);

        _boris.Deactivate();
        await _db.SaveChangesAsync();
        var inactive = await _applicant.PostAsJsonAsync(Swaps, proposal);
        Assert.Equal(HttpStatusCode.Conflict, inactive.StatusCode);
        Assert.Empty(await List(_applicant));
        await AssertAssigned(offered, _anna);
        await AssertAssigned(target, _boris);
    }

    [Fact]
    public async Task DraftConflictAtAnotherShopIsCheckedAgainAtFinalApproval()
    {
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddDays(1));
        await _db.SaveChangesAsync();
        var swap = await Propose(offered, target);
        await Respond(swap.Id, true);
        var conflicting = AddShift(_boris, _yard, offered.StartsAtUtc.AddHours(1), published: false);
        await _db.SaveChangesAsync();

        var response = await _manager.PutAsync($"{Swaps}/{swap.Id}/approve", null);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        await AssertAssigned(offered, _anna);
        await AssertAssigned(target, _boris);
        await AssertAssigned(conflicting, _boris);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task EditedOrCancelledTargetExpiresAndCannotBeApproved(bool cancel)
    {
        var offered = AddShift(_anna, _shore, _start);
        var target = AddShift(_boris, _yard, _start.AddDays(1));
        await _db.SaveChangesAsync();
        var swap = await Propose(offered, target);
        await Respond(swap.Id, true);
        var edit = cancel ? await _manager.PostAsync($"/api/v1/shifts/{target.Id}/cancel", null)
            : await _manager.PutAsJsonAsync($"/api/v1/shifts/{target.Id}", new UpdateShiftRequest(
                target.StartsAtUtc.AddHours(1), target.EndsAtUtc.AddHours(1), target.RequiredPosition, _boris.Id, null), Json);
        edit.EnsureSuccessStatusCode();

        var expired = Assert.Single(await List(_applicant));
        Assert.Equal(SwapStatus.Expired, expired.Status);
        Assert.Equal(0, await _manager.GetFromJsonAsync<int>(PendingCount));
        Assert.Equal(target.StartsAtUtc, expired.TargetShift.StartsAtUtc);
        Assert.Equal(HttpStatusCode.Conflict, (await _manager.PutAsync($"{Swaps}/{swap.Id}/approve", null)).StatusCode);
        await AssertAssigned(offered, _anna);
        await AssertAssigned(target, _boris);
    }

    [Fact]
    public async Task ConcurrentApprovalsWithOneSharedShift_CommitOnlyOneCompleteExchange()
    {
        var vera = AddEmployee("Вера", 4, Position.Barista, _shore);
        var offered = AddShift(_anna, _shore, _start);
        var firstTarget = AddShift(_boris, _yard, _start.AddDays(1));
        var secondTarget = AddShift(vera, _shore, _start.AddDays(2));
        await _db.SaveChangesAsync();
        var first = await Propose(offered, firstTarget);
        var second = await Propose(offered, secondTarget);
        await Respond(first.Id, true);
        using var otherPeer = ClientFor(vera);
        (await otherPeer.PutAsJsonAsync($"{Swaps}/{second.Id}/peer-response", new { accept = true })).EnsureSuccessStatusCode();

        var results = await Task.WhenAll(_manager.PutAsync($"{Swaps}/{first.Id}/approve", null),
            _manager.PutAsync($"{Swaps}/{second.Id}/approve", null));
        Assert.Equal(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }, results.Select(r => r.StatusCode).Order());
        var firstWon = results[0].IsSuccessStatusCode;
        Assert.Equal(2, await _db.Notifications.CountAsync(n => n.Kind == NotificationKind.SwapApproved));
        var swaps = await List(_applicant);
        Assert.Equal(firstWon ? first.Id : second.Id, Assert.Single(swaps, s => s.Status == SwapStatus.Approved).Id);
        Assert.Equal(firstWon ? second.Id : first.Id, Assert.Single(swaps, s => s.Status == SwapStatus.Expired).Id);
        await AssertAssigned(offered, firstWon ? _boris : vera);
        await AssertAssigned(firstTarget, firstWon ? _anna : _boris);
        await AssertAssigned(secondTarget, firstWon ? vera : _anna);
    }

    private Employee AddEmployee(string name, int number, Position position, CoffeeShop primaryShop)
    {
        var employee = Employee.Create(name, $"employee{number}@coffee.test", $"+799900001{number:00}", position, primaryShop.Id);
        _db.Add(employee);
        return employee;
    }

    private Shift AddShift(Employee employee, CoffeeShop shop, DateTimeOffset start, bool published = true)
    {
        var shift = Shift.Create(shop.Id, start, start.AddHours(6), Position.Barista, employee.Id);
        if (published)
        {
            shift.Publish();
        }
        _db.Add(shift);
        return shift;
    }

    private HttpClient ClientFor(Employee employee)
    {
        var client = _factory.CreateClient();
        var token = _scope.ServiceProvider.GetRequiredService<IJwtTokenGenerator>().GenerateToken(employee);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private async Task<SwapResponse> Propose(Shift offered, Shift target)
    {
        var response = await _applicant.PostAsJsonAsync(Swaps, new CreateSwapRequest(offered.Id, target.Id), Json);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SwapResponse>(Json))!;
    }

    private async Task Respond(Guid id, bool accept) =>
        (await _peer.PutAsJsonAsync($"{Swaps}/{id}/peer-response", new { accept })).EnsureSuccessStatusCode();

    private static async Task<SwapResponse[]> List(HttpClient client) => (await client.GetFromJsonAsync<SwapResponse[]>(Swaps, Json))!;

    private async Task AssertAssigned(Shift shift, Employee employee) =>
        Assert.Equal(employee.Id, await _db.Shifts.AsNoTracking().Where(s => s.Id == shift.Id).Select(s => s.AssignedEmployeeId).SingleAsync());
}
