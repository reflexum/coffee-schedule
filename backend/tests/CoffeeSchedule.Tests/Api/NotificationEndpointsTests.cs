using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Notifications;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace CoffeeSchedule.Tests.Api;

[Collection(nameof(PostgresFixture))]
public sealed class NotificationEndpointsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Inbox = "/api/v1/notifications/my";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };
    private readonly ApiTestWebApplicationFactory _factory = new(postgres);
    private readonly CoffeeShop _shop = CoffeeShop.Create("Рябина", "Центр", "Asia/Yekaterinburg", new(8, 0), new(22, 0));
    private readonly DateTimeOffset _start = new(2031, 5, 6, 8, 0, 0, TimeSpan.Zero);
    private AsyncServiceScope _scope;
    private AppDbContext _db = null!;
    private Employee _anna = null!;
    private Employee _boris = null!;
    private HttpClient _manager = null!;
    private HttpClient _annaClient = null!;
    private HttpClient _borisClient = null!;

    public async Task InitializeAsync()
    {
        _manager = _factory.CreateClient();
        await _factory.AuthenticateAsManagerAsync(_manager);
        _scope = _factory.Services.CreateAsyncScope();
        _db = _scope.ServiceProvider.GetRequiredService<AppDbContext>();
        _anna = Employee.Create("Анна", "anna@coffee.test", "+79990000101", Position.Barista, _shop.Id);
        _boris = Employee.Create("Борис", "boris@coffee.test", "+79990000102", Position.Barista, _shop.Id);
        _db.AddRange(_shop, _anna, _boris);
        await _db.SaveChangesAsync();
        _annaClient = ClientFor(_anna);
        _borisClient = ClientFor(_boris);
    }

    public async Task DisposeAsync()
    {
        await _scope.DisposeAsync();
        await _factory.DisposeAsync();
    }

    [Fact]
    public async Task ConcurrentPublicationDeliversOnceAndOnlyTheAssigneeCanReadIt()
    {
        var draft = Draft(_anna);
        await _db.SaveChangesAsync();
        Assert.Empty((await List(_annaClient)).Items);

        var url = $"/api/v1/shifts/{draft.Id}/publish";
        var results = await Task.WhenAll(_manager.PostAsync(url, null), _manager.PostAsync(url, null));
        Assert.Contains(results, r => r.IsSuccessStatusCode);
        Assert.All(results, r => Assert.True(r.IsSuccessStatusCode || r.StatusCode == HttpStatusCode.Conflict));
        (await _manager.PostAsync(url, null)).EnsureSuccessStatusCode();
        var published = Assert.Single((await List(_annaClient)).Items);
        Assert.Equal(NotificationKind.ShiftAssigned, published.Kind);
        Assert.True(await _annaClient.GetFromJsonAsync<bool>(Inbox + "/unread"));
        Assert.Null(published.ReadAtUtc);
        Assert.Equal(_shop.TimeZoneId, published.TimeZoneId);
        Assert.Equal(_start, published.StartsAtUtc);
        Assert.Empty((await List(_borisClient)).Items);
        Assert.Empty((await List(_manager)).Items);
        using var anonymous = _factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(Inbox)).StatusCode);

        var read = $"{Inbox}/{published.Id}/read";
        Assert.Equal(HttpStatusCode.NotFound, (await _borisClient.PutAsync(read, null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _manager.GetAsync($"{Inbox}?before={published.Id}")).StatusCode);
        (await _annaClient.PutAsync(read, null)).EnsureSuccessStatusCode();
        var readAt = Assert.Single((await List(_annaClient)).Items).ReadAtUtc;
        Assert.NotNull(readAt);
        (await _annaClient.PutAsync(read, null)).EnsureSuccessStatusCode();
        Assert.Equal(readAt, Assert.Single((await List(_annaClient)).Items).ReadAtUtc);
        Assert.False(await _annaClient.GetFromJsonAsync<bool>(Inbox + "/unread"));

        var edit = new UpdateShiftRequest(_start, _start.AddHours(6), Position.Barista, _boris.Id, null);
        (await _manager.PutAsJsonAsync($"/api/v1/shifts/{draft.Id}", edit, Json)).EnsureSuccessStatusCode();
        (await _manager.PostAsync($"/api/v1/shifts/{draft.Id}/cancel", null)).EnsureSuccessStatusCode();
        Assert.Equal(new[] { NotificationKind.ShiftReassigned, NotificationKind.ShiftAssigned },
            (await List(_annaClient)).Items.Select(n => n.Kind));
        Assert.Equal(new[] { NotificationKind.ShiftCancelled, NotificationKind.ShiftAssigned },
            (await List(_borisClient)).Items.Select(n => n.Kind));
    }

    [Fact]
    public async Task PublishWeekOnlyDeliversAfterEveryDraftCanBePublished()
    {
        Draft(_anna);
        var vacancy = Draft(null);
        await _db.SaveChangesAsync();
        var url = $"/api/v1/shops/{_shop.Id}/schedule/publish";
        var period = new PublishScheduleRequest(_start.AddDays(-1), _start.AddDays(2));
        Assert.False((await _manager.PostAsJsonAsync(url, period)).IsSuccessStatusCode);
        Assert.Empty((await List(_annaClient)).Items);
        vacancy.UpdateSchedule(_start, _start.AddHours(6), Position.Barista, _boris.Id, null);
        await _db.SaveChangesAsync();
        (await _manager.PostAsJsonAsync(url, period)).EnsureSuccessStatusCode();
        (await _manager.PostAsJsonAsync(url, period)).EnsureSuccessStatusCode();
        Assert.Equal(NotificationKind.ShiftAssigned, Assert.Single((await List(_annaClient)).Items).Kind);
        Assert.Equal(NotificationKind.ShiftAssigned, Assert.Single((await List(_borisClient)).Items).Kind);
    }

    [Fact]
    public async Task PagingNotificationsWithEqualTimestampsSkipsNoRecords()
    {
        var notices = Enumerable.Range(0, 34).Select(_ => new EmployeeNotification
        {
            EmployeeId = _anna.Id,
            Kind = NotificationKind.ShiftAssigned,
            CoffeeShopName = _shop.Name,
            TimeZoneId = _shop.TimeZoneId,
            StartsAtUtc = _start,
            EndsAtUtc = _start.AddHours(6),
            RequiredPosition = Position.Barista,
            CreatedAtUtc = _start
        }).ToArray();
        _db.AddRange(notices);
        await _db.SaveChangesAsync();

        var first = await List(_annaClient);
        Assert.Equal(30, first.Items.Count);
        Assert.Equal(first.Items[^1].Id, first.NextCursor);
        var next = await _annaClient.GetFromJsonAsync<NotificationPage>($"{Inbox}?before={first.NextCursor}", Json);
        Assert.NotNull(next);
        Assert.Null(next.NextCursor);
        Assert.Equal(notices.Select(n => n.Id).Order(), first.Items.Concat(next.Items).Select(n => n.Id).Order());
    }

    private HttpClient ClientFor(Employee employee)
    {
        var client = _factory.CreateClient();
        var token = _scope.ServiceProvider.GetRequiredService<IJwtTokenGenerator>().GenerateToken(employee);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private Shift Draft(Employee? employee)
    {
        var shift = Shift.Create(_shop.Id, _start, _start.AddHours(6), Position.Barista, employee?.Id);
        _db.Add(shift);
        return shift;
    }

    private static async Task<NotificationPage> List(HttpClient client) =>
        (await client.GetFromJsonAsync<NotificationPage>(Inbox, Json))!;
}
