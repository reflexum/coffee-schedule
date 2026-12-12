using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Notifications;
using CoffeeSchedule.Application.Profile;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.AspNetCore.TestHost;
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
    public async Task MedicalReminderUsesLocalMidnightAndBecomesUnreadAgainOnExpiry()
    {
        var clock = new TestClock { Now = new(2031, 5, 1, 18, 59, 0, TimeSpan.Zero) };
        await using var datedApp = _factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock)));
        using var anna = datedApp.CreateClient();
        anna.DefaultRequestHeaders.Authorization = _annaClient.DefaultRequestHeaders.Authorization;
        using var manager = datedApp.CreateClient();
        manager.DefaultRequestHeaders.Authorization = _manager.DefaultRequestHeaders.Authorization;
        var managerId = (await manager.GetFromJsonAsync<JsonElement>("/api/v1/profile/me")).GetProperty("employeeId").GetGuid();
        var until = new DateOnly(2031, 5, 16);
        foreach (var id in new[] { _anna.Id, managerId })
            (await manager.PutAsJsonAsync($"/api/v1/employees/{id}/documents", new { medicalValidUntil = until })).EnsureSuccessStatusCode();

        Assert.Null((await List(anna)).MedicalReminder);
        Assert.Null((await List(anna)).TeamMedicalCount);
        Assert.Equal(0, (await List(manager)).TeamMedicalCount);
        Assert.False(await anna.GetFromJsonAsync<bool>(Inbox + "/unread"));
        clock.Now = clock.Now.AddMinutes(1); // Midnight in Yekaterinburg, still May 1 UTC.
        Assert.Equal(new MedicalReminder(MedicalReminderKind.Expiring, until, 14, null), (await List(anna)).MedicalReminder);
        Assert.True(await anna.GetFromJsonAsync<bool>(Inbox + "/unread"));
        Assert.Null((await List(manager)).MedicalReminder);
        Assert.Equal(1, (await List(manager)).TeamMedicalCount);

        var request = new { kind = "Expiring", medicalValidUntil = until };
        const string read = Inbox + "/medical/read";
        var firstRead = clock.Now;
        (await anna.PutAsJsonAsync(read, request)).EnsureSuccessStatusCode();
        clock.Now = clock.Now.AddDays(14);
        (await anna.PutAsJsonAsync(read, request)).EnsureSuccessStatusCode();
        Assert.Equal(new MedicalReminder(MedicalReminderKind.Expiring, until, 0, firstRead), (await List(anna)).MedicalReminder);
        Assert.False(await anna.GetFromJsonAsync<bool>(Inbox + "/unread"));
        var documents = (await anna.GetFromJsonAsync<JsonElement>("/api/v1/profile/me")).GetProperty("documents");
        Assert.Equal("Valid", documents.GetProperty("medicalStatus").GetString());
        Assert.Equal("Expiring", documents.GetProperty("medicalReminder").GetString());
        Assert.Equal(0, documents.GetProperty("daysLeft").GetInt32());

        clock.Now = clock.Now.AddDays(1);
        Assert.Equal(new MedicalReminder(MedicalReminderKind.Expired, until, -1, null), (await List(anna)).MedicalReminder);
        Assert.Equal(HttpStatusCode.Conflict, (await anna.PutAsJsonAsync(read, request)).StatusCode);
        Assert.True(await anna.GetFromJsonAsync<bool>(Inbox + "/unread"));
        (await anna.PutAsJsonAsync(read, request with { kind = "Expired" })).EnsureSuccessStatusCode();
        Assert.False(await anna.GetFromJsonAsync<bool>(Inbox + "/unread"));
        Assert.Equal(new MedicalReminder(MedicalReminderKind.Expiring, until, 0, null), (await List(manager)).MedicalReminder);
        Assert.Equal(2, (await List(manager)).TeamMedicalCount);
    }

    [Fact]
    public async Task MedicalReminderIsPersonalAndChangingDeadlineInvalidatesOldRead()
    {
        const string read = Inbox + "/medical/read";
        var route = $"/api/v1/employees/{_anna.Id}/documents";
        var data = new { medicalValidUntil = "2024-06-05", certificationLevel = "II" };
        var request = new { data.medicalValidUntil, kind = "Expired" };
        Assert.Null((await List(_annaClient)).MedicalReminder);
        (await _manager.PutAsJsonAsync(route, data)).EnsureSuccessStatusCode();
        Assert.Null((await List(_borisClient)).MedicalReminder);
        Assert.Equal(HttpStatusCode.Conflict, (await _borisClient.PutAsJsonAsync(read, request)).StatusCode);
        Assert.True(await _annaClient.GetFromJsonAsync<bool>(Inbox + "/unread"));

        using var otherDevice = ClientFor(_anna);
        var reads = await Task.WhenAll(_annaClient.PutAsJsonAsync(read, request), otherDevice.PutAsJsonAsync(read, request));
        Assert.All(reads, response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));
        (await _manager.PutAsJsonAsync(route, data with { certificationLevel = "III" })).EnsureSuccessStatusCode();
        Assert.NotNull((await List(otherDevice)).MedicalReminder?.ReadAtUtc);
        Assert.False(await otherDevice.GetFromJsonAsync<bool>(Inbox + "/unread"));

        (await _manager.PutAsJsonAsync(route, data with { medicalValidUntil = "2024-06-06" })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await _annaClient.PutAsJsonAsync(read, request)).StatusCode);
        Assert.True(await otherDevice.GetFromJsonAsync<bool>(Inbox + "/unread"));
        (await _manager.PutAsJsonAsync(route, new { })).EnsureSuccessStatusCode();
        Assert.Null((await List(otherDevice)).MedicalReminder);
        Assert.False(await _annaClient.GetFromJsonAsync<bool>(Inbox + "/unread"));
    }

    [Fact]
    public async Task OnlyManagerCanSeeMedicalSummaryInTheDirectory()
    {
        _boris.ChangePosition(Position.ShiftLead);
        _anna.UpdateDocuments(new(2024, 6, 5), "II", null, new(2024, 5, 1));
        await _db.SaveChangesAsync();
        using var lead = ClientFor(_boris);
        Assert.Null((await List(lead)).TeamMedicalCount);
        const string employees = "/api/v1/employees";
        var team = await _manager.GetFromJsonAsync<JsonElement>(employees);
        var anna = Assert.Single(team.EnumerateArray(), e => e.GetProperty("id").GetGuid() == _anna.Id);
        var medical = anna.GetProperty("medical");
        Assert.Equal("2024-06-05", medical.GetProperty("medicalValidUntil").GetString());
        Assert.Equal("Expired", medical.GetProperty("medicalStatus").GetString());
        Assert.Equal("Expired", medical.GetProperty("medicalReminder").GetString());
        Assert.True(medical.GetProperty("daysLeft").GetInt32() < 0);
        Assert.False(medical.TryGetProperty("certificationLevel", out _));
        var redacted = await lead.GetFromJsonAsync<JsonElement>(employees);
        Assert.All(redacted.EnumerateArray(), e => Assert.False(e.TryGetProperty("medical", out _)));
    }

    [Fact]
    public async Task PagingNotificationsWithEqualTimestampsSkipsNoRecords()
    {
        _anna.UpdateDocuments(new(2024, 6, 5), null, null, new(2024, 5, 1));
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
        Assert.NotNull(first.MedicalReminder);
        Assert.Equal(30, first.Items.Count);
        Assert.Equal(first.Items[^1].Id, first.NextCursor);
        var next = await _annaClient.GetFromJsonAsync<NotificationPage>($"{Inbox}?before={first.NextCursor}", Json);
        Assert.NotNull(next);
        Assert.Null(next.MedicalReminder);
        Assert.Null(next.NextCursor);
        Assert.Equal(notices.Select(n => n.Id).Order(), first.Items.Concat(next.Items).Select(n => n.Id).Order());
    }

    private sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; }
        public override DateTimeOffset GetUtcNow() => Now;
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
