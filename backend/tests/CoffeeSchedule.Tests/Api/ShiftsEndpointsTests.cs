using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using CoffeeSchedule.Application.CoffeeShops;
using CoffeeSchedule.Application.Employees;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace CoffeeSchedule.Tests.Api;

[Collection(nameof(PostgresFixture))]
public class ShiftsEndpointsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly ApiTestWebApplicationFactory _factory = new(postgres);
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        _client = _factory.CreateClient();
        await _factory.AuthenticateAsManagerAsync(_client);
    }

    public async Task DisposeAsync()
    {
        await _factory.DisposeAsync();
    }

    [Fact]
    public async Task CreateAndPublishShift_ValidWorkflow_Succeeds()
    {
        var shop = await CreateShopAsync("Покровка", "ул. Покровка, 10");
        var barista = await CreateEmployeeAsync("Анна Смирнова", "anna@coffee.ru", "+79991112233", Position.Barista, shop.Id);

        var start = new DateTimeOffset(2026, 12, 10, 9, 0, 0, TimeSpan.FromHours(3));
        var end = new DateTimeOffset(2026, 12, 10, 17, 0, 0, TimeSpan.FromHours(3));

        var createResponse = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start, end, Position.Barista, barista.Id, "Утренняя смена"),
            JsonOptions);

        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var created = await createResponse.Content.ReadFromJsonAsync<ShiftResponse>(JsonOptions);
        Assert.NotNull(created);
        Assert.Equal(ShiftStatus.Draft, created.Status);
        Assert.Equal(barista.Id, created.AssignedEmployeeId);

        var publishResponse = await _client.PostAsync($"/api/v1/shifts/{created.Id}/publish", null);
        Assert.Equal(HttpStatusCode.OK, publishResponse.StatusCode);
        var published = await publishResponse.Content.ReadFromJsonAsync<ShiftResponse>(JsonOptions);
        Assert.NotNull(published);
        Assert.Equal(ShiftStatus.Published, published.Status);
        Assert.NotNull(published.PublishedAtUtc);
    }

    [Fact]
    public async Task AssignOverlappingShiftAcrossDifferentShops_Returns409Conflict()
    {
        var shopA = await CreateShopAsync("Кофейня А", "ул. Ленина, 1");
        var shopB = await CreateShopAsync("Кофейня Б", "ул. Мира, 2");
        var barista = await CreateEmployeeAsync("Иван Иванов", "ivan@coffee.ru", "+79992223344", Position.Barista, shopA.Id);

        var accessResp = await _client.PostAsync($"/api/v1/employees/{barista.Id}/shops/{shopB.Id}", null);
        Assert.Equal(HttpStatusCode.NoContent, accessResp.StatusCode);

        var day = new DateTimeOffset(2026, 12, 11, 9, 0, 0, TimeSpan.Zero);
        var firstShiftResp = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shopA.Id, day, day.AddHours(8), Position.Barista, barista.Id, null),
            JsonOptions);
        Assert.Equal(HttpStatusCode.Created, firstShiftResp.StatusCode);

        var overlappingResp = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shopB.Id, day.AddHours(6), day.AddHours(12), Position.Barista, barista.Id, null),
            JsonOptions);
        Assert.Equal(HttpStatusCode.Conflict, overlappingResp.StatusCode);

        var adjacentResp = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shopB.Id, day.AddHours(8), day.AddHours(13), Position.Barista, barista.Id, null),
            JsonOptions);
        Assert.Equal(HttpStatusCode.Created, adjacentResp.StatusCode);
    }

    [Fact]
    public async Task CancelledShift_DoesNotBlockNewShiftInSameWindow()
    {
        var shop = await CreateShopAsync("Тверская", "Тверская, 5");
        var barista = await CreateEmployeeAsync("Ольга Козлова", "olga@coffee.ru", "+79993334455", Position.Barista, shop.Id);

        var start = new DateTimeOffset(2026, 12, 12, 8, 0, 0, TimeSpan.Zero);
        var createResp = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start, start.AddHours(8), Position.Barista, barista.Id, null),
            JsonOptions);
        var shift = await createResp.Content.ReadFromJsonAsync<ShiftResponse>(JsonOptions);
        Assert.NotNull(shift);

        var cancelResp = await _client.PostAsync($"/api/v1/shifts/{shift.Id}/cancel", null);
        Assert.Equal(HttpStatusCode.OK, cancelResp.StatusCode);

        var replacementResp = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start, start.AddHours(8), Position.Barista, barista.Id, null),
            JsonOptions);
        Assert.Equal(HttpStatusCode.Created, replacementResp.StatusCode);
    }

    [Fact]
    public async Task TraineeAssignedToBaristaShift_Returns422UnprocessableEntity()
    {
        var shop = await CreateShopAsync("Арбат", "Арбат, 15");
        var trainee = await CreateEmployeeAsync("Егор Новиков", "egor@coffee.ru", "+79994445566", Position.Trainee, shop.Id);

        var start = new DateTimeOffset(2026, 12, 13, 9, 0, 0, TimeSpan.Zero);
        var response = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start, start.AddHours(6), Position.Barista, trainee.Id, null),
            JsonOptions);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }

    [Fact]
    public async Task PublishShopSchedule_PublishesAssignedDraftsAndBlocksWhenUnassignedExist()
    {
        var shop = await CreateShopAsync("Садовая", "Садовая, 3");
        var barista = await CreateEmployeeAsync("Дарья Попова", "daria@coffee.ru", "+79995556677", Position.Barista, shop.Id);

        var start = new DateTimeOffset(2026, 12, 14, 9, 0, 0, TimeSpan.Zero);
        var assignedResp = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start, start.AddHours(8), Position.Barista, barista.Id, null),
            JsonOptions);
        Assert.Equal(HttpStatusCode.Created, assignedResp.StatusCode);

        var unassignedResp = await _client.PostAsJsonAsync(
            "/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start.AddDays(1), start.AddDays(1).AddHours(8), Position.Barista, null, null),
            JsonOptions);
        var unassigned = await unassignedResp.Content.ReadFromJsonAsync<ShiftResponse>(JsonOptions);
        Assert.NotNull(unassigned);

        var failedPublish = await _client.PostAsJsonAsync(
            $"/api/v1/shops/{shop.Id}/schedule/publish",
            new PublishScheduleRequest(start.AddHours(-1), start.AddDays(3)),
            JsonOptions);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, failedPublish.StatusCode);

        var assignResp = await _client.PutAsJsonAsync(
            $"/api/v1/shifts/{unassigned.Id}",
            new UpdateShiftRequest(start.AddDays(1), start.AddDays(1).AddHours(8), Position.Barista, barista.Id, "Закрыто"),
            JsonOptions);
        Assert.Equal(HttpStatusCode.OK, assignResp.StatusCode);

        var okPublish = await _client.PostAsJsonAsync(
            $"/api/v1/shops/{shop.Id}/schedule/publish",
            new PublishScheduleRequest(start.AddHours(-1), start.AddDays(3)),
            JsonOptions);
        Assert.Equal(HttpStatusCode.OK, okPublish.StatusCode);

        var publishResult = await okPublish.Content.ReadFromJsonAsync<PublishScheduleResponse>(JsonOptions);
        Assert.NotNull(publishResult);
        Assert.Equal(2, publishResult.PublishedCount);
    }

    [Fact]
    public async Task AssignmentCandidates_CombinesNetworkBookingsAndOvernightPreferences()
    {
        var shop = await CreateShopAsync("Берег", "Набережная, 8");
        var other = await CreateShopAsync("Двор", "Мира, 12");
        var anna = await CreateEmployeeAsync("Анна", "anna@coffee.test", "+79990001101", Position.Barista, shop.Id);
        var lead = await CreateEmployeeAsync("Елена", "lena@coffee.test", "+79990001102", Position.ShiftLead, shop.Id);
        await CreateEmployeeAsync("Стажёр", "trainee@coffee.test", "+79990001103", Position.Trainee, shop.Id);
        await CreateEmployeeAsync("Софья", "sofia@coffee.test", "+79990001104", Position.Barista, other.Id);
        var inactive = await CreateEmployeeAsync("Илья", "ilya@coffee.test", "+79990001105", Position.Barista, shop.Id);
        (await _client.PostAsync($"/api/v1/employees/{anna.Id}/shops/{other.Id}", null)).EnsureSuccessStatusCode();

        var date = new DateOnly(2030, 2, 18);
        // 21:00 to 01:00 in Moscow, crossing the local date boundary.
        var start = new DateTimeOffset(2030, 2, 18, 18, 0, 0, TimeSpan.Zero);
        var end = start.AddHours(4);
        var crossShop = Shift.Create(other.Id, start, start.AddHours(1), Position.Barista, anna.Id);
        var published = Shift.Create(shop.Id, start.AddHours(1), start.AddHours(2), Position.Barista, anna.Id);
        published.Publish();
        var cancelled = Shift.Create(shop.Id, start.AddHours(2), end, Position.Barista, anna.Id);
        cancelled.Cancel();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Employees.FindAsync(inactive.Id))!.Deactivate();
            db.Shifts.AddRange(crossShop, published, cancelled,
                Shift.Create(shop.Id, start.AddHours(-1), start, Position.Barista, anna.Id),
                Shift.Create(shop.Id, end, end.AddHours(1), Position.Barista, anna.Id));
            db.ShiftPreferences.AddRange(
                ShiftPreference.Create(anna.Id, date, new(20, 0), new(21, 0), PreferenceType.Preferred, "До смены", date),
                ShiftPreference.Create(anna.Id, date, new(22, 0), new(23, 0), PreferenceType.Unavailable, "Занятия", date),
                ShiftPreference.Create(anna.Id, date.AddDays(1), new(0, 0), new(0, 45), PreferenceType.Preferred, "Могу помочь", date),
                ShiftPreference.Create(anna.Id, date.AddDays(1), new(1, 0), new(2, 0), PreferenceType.Unavailable, "После смены", date),
                ShiftPreference.Create(lead.Id, date.AddDays(1), null, null, PreferenceType.Preferred, "Весь день", date));
            await db.SaveChangesAsync();
        }

        var url = CandidatesUrl(shop.Id, start, end);
        var candidates = await _client.GetFromJsonAsync<AssignmentCandidateResponse[]>(url, JsonOptions);
        Assert.NotNull(candidates);
        Assert.Equal(2, candidates.Length);
        var employee = Assert.Single(candidates, c => c.EmployeeId == anna.Id);
        Assert.Equal("Анна", employee.FullName);
        Assert.Equal(Position.Barista, employee.Position);
        Assert.Equal(new[] { "Двор", "Берег" }, employee.BusyShifts.Select(s => s.CoffeeShopName));
        Assert.Equal(crossShop.StartsAtUtc, employee.BusyShifts[0].StartsAtUtc);
        Assert.Equal(crossShop.EndsAtUtc, employee.BusyShifts[0].EndsAtUtc);
        Assert.Equal(new[] { "Занятия", "Могу помочь" }, employee.Preferences.Select(p => p.Comment));
        Assert.Equal(PreferenceType.Unavailable, employee.Preferences[0].Type);
        Assert.Equal(date.AddDays(1), employee.Preferences[1].Date);
        Assert.Equal(new TimeOnly(0, 45), employee.Preferences[1].EndTime);
        var free = Assert.Single(candidates, c => c.EmployeeId == lead.Id);
        Assert.Empty(free.BusyShifts);
        Assert.Null(Assert.Single(free.Preferences).StartTime);

        var editing = await _client.GetFromJsonAsync<AssignmentCandidateResponse[]>($"{url}&excludeShiftId={published.Id}", JsonOptions);
        Assert.Equal("Двор", Assert.Single(editing!.Single(c => c.EmployeeId == anna.Id).BusyShifts).CoffeeShopName);
        var foreign = await _client.GetAsync($"{url}&excludeShiftId={crossShop.Id}");
        Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);

        var untilMidnight = await _client.GetFromJsonAsync<AssignmentCandidateResponse[]>(CandidatesUrl(shop.Id, start, end.AddHours(-1)), JsonOptions);
        Assert.Empty(untilMidnight!.Single(c => c.EmployeeId == lead.Id).Preferences);
    }

    [Theory]
    [InlineData(Position.Barista, HttpStatusCode.Forbidden)]
    [InlineData(Position.Trainee, HttpStatusCode.Forbidden)]
    [InlineData(Position.ShiftLead, HttpStatusCode.OK)]
    public async Task AssignmentCandidates_EnforcesPlanningRoles(Position role, HttpStatusCode expected)
    {
        var shop = await CreateShopAsync("Берег", "Мира, 10");
        const string email = "team@coffee.test";
        const string password = "ShiftTest123!";
        (await _client.PostAsJsonAsync("/api/v1/employees",
            new CreateEmployeeRequest("Сотрудник", email, "+79990001201", role, shop.Id, password), JsonOptions)).EnsureSuccessStatusCode();
        using var client = _factory.CreateClient();
        var url = CandidatesUrl(shop.Id, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddHours(8));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(url)).StatusCode);
        await _factory.LoginAsAsync(client, email, password);
        Assert.Equal(expected, (await client.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task AssignmentCandidates_RepeatedHourMatchesOnlyWorkedMinutesOnBothSides()
    {
        CoffeeShop shop;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            shop = CoffeeShop.Create("Кофейня", "Центр", "America/New_York", new(0, 0), new(12, 0));
            var employee = Employee.Create("Анна", "anna@coffee.test", "+79990001301", Position.Barista, shop.Id);
            db.CoffeeShops.Add(shop);
            db.Employees.Add(employee);
            var date = new DateOnly(2026, 11, 1);
            db.ShiftPreferences.AddRange(
                ShiftPreference.Create(employee.Id, date, new(1, 5), new(1, 15), PreferenceType.Preferred, "После перевода", date),
                ShiftPreference.Create(employee.Id, date, new(1, 20), new(1, 30), PreferenceType.Unavailable, "Между интервалами", date),
                ShiftPreference.Create(employee.Id, date, new(1, 45), new(1, 55), PreferenceType.Unavailable, "До перевода", date));
            await db.SaveChangesAsync();
        }

        var start = new DateTimeOffset(2026, 11, 1, 5, 40, 0, TimeSpan.Zero);
        var end = start.AddMinutes(35); // 01:40 EDT to 01:15 EST.
        var candidates = await _client.GetFromJsonAsync<AssignmentCandidateResponse[]>(CandidatesUrl(shop.Id, start, end), JsonOptions);
        var result = Assert.Single(candidates!);
        Assert.Equal(new[] { "После перевода", "До перевода" }, result.Preferences.Select(p => p.Comment));
    }

    [Fact]
    public async Task History_CapturesPreviousAndNextValuesForEverySchedulingOperation()
    {
        var shop = await CreateShopAsync("Маяк", "Мира, 2");
        var employee = await CreateEmployeeAsync("Анна Петрова", "anna@coffee.test", "+79999999001", Position.Barista, shop.Id);
        var start = DateTimeOffset.UtcNow.Date.AddDays(2);
        var create = await _client.PostAsJsonAsync("/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start, start.AddHours(4), Position.Barista, null, null), JsonOptions);
        create.EnsureSuccessStatusCode();
        var shift = (await create.Content.ReadFromJsonAsync<ShiftResponse>(JsonOptions))!;
        var url = $"/api/v1/shifts/{shift.Id}";
        (await _client.PutAsJsonAsync(url, new UpdateShiftRequest(start, start.AddHours(4),
            Position.Barista, employee.Id, null), JsonOptions)).EnsureSuccessStatusCode();
        (await _client.PutAsJsonAsync(url, new UpdateShiftRequest(start.AddHours(1), start.AddHours(4),
            Position.Barista, employee.Id, "Открытие"), JsonOptions)).EnsureSuccessStatusCode();
        (await _client.PostAsJsonAsync($"/api/v1/shops/{shop.Id}/schedule/publish",
            new PublishScheduleRequest(start, start.AddDays(1)), JsonOptions)).EnsureSuccessStatusCode();
        (await _client.PostAsync(url + "/cancel", null)).EnsureSuccessStatusCode();

        var history = (await _client.GetFromJsonAsync<ShiftHistoryResponse[]>(url + "/history", JsonOptions))!;
        Assert.Equal(["Created", "Reassigned", "Rescheduled", "Published", "Cancelled"], history.Select(e => e.Event));
        Assert.All(history, e => Assert.Equal("Управляющий Тест", e.ActorName));
        Assert.Null(history[0].Before);
        Assert.Null(history[1].Before!.AssignedEmployeeId);
        Assert.Equal(employee.Id, history[1].After.AssignedEmployeeId);
        Assert.Equal("Анна Петрова", history[1].After.AssignedEmployeeName);
        for (var i = 1; i < history.Length; i++)
        {
            Assert.Equal(history[i - 1].After, history[i].Before);
        }
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"/api/v1/shifts/{Guid.NewGuid()}/history")).StatusCode);
    }

    [Fact]
    public async Task Attendance_UsesServerClockEnforcesOwnershipAndAuditsManagerCorrection()
    {
        var shop = await CreateShopAsync("Озеро", "Садовая, 6");
        const string email = "anna@coffee.test";
        const string password = "ShiftTest123!";
        var person = await _client.PostAsJsonAsync("/api/v1/employees",
            new CreateEmployeeRequest("Анна Петрова", email, "+79999999002", Position.Barista, shop.Id, password), JsonOptions);
        var anna = (await person.Content.ReadFromJsonAsync<EmployeeResponse>(JsonOptions))!;
        var start = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds()).AddMinutes(-12);
        var create = await _client.PostAsJsonAsync("/api/v1/shifts",
            new CreateShiftRequest(shop.Id, start, start.AddHours(6), Position.Barista, anna.Id, null), JsonOptions);
        var id = (await create.Content.ReadFromJsonAsync<ShiftResponse>(JsonOptions))!.Id;
        var path = $"/api/v1/shifts/{id}";
        using var barista = _factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await barista.PostAsync(path + "/check-in", null)).StatusCode);
        await _factory.LoginAsAsync(barista, email, password);
        Assert.Equal(HttpStatusCode.Conflict, (await barista.PostAsync(path + "/check-in", null)).StatusCode);
        (await _client.PostAsync(path + "/publish", null)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.PostAsync(path + "/check-in", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await barista.PostAsync(path + "/check-out", null)).StatusCode);
        var checkIn = await barista.PostAsync(path + "/check-in", null);
        checkIn.EnsureSuccessStatusCode();
        var attendance = (await checkIn.Content.ReadFromJsonAsync<AttendanceResponse>())!;
        Assert.Equal(12, attendance.LatenessMinutes);
        (await barista.PostAsync(path + "/check-in", null)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync(path + "/cancel", null)).StatusCode);
        (await barista.PostAsync(path + "/check-out", null)).EnsureSuccessStatusCode();
        (await barista.PostAsync(path + "/check-out", null)).EnsureSuccessStatusCode();

        var fix = new CorrectAttendanceRequest(start, start.AddMinutes(10), "Проверено время по журналу");
        Assert.Equal(HttpStatusCode.Forbidden, (await barista.PutAsJsonAsync(path + "/attendance", fix)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await barista.GetAsync(path + "/history")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(path + "/attendance", fix with { Reason = "  " })).StatusCode);
        var corrected = await _client.PutAsJsonAsync(path + "/attendance", fix);
        corrected.EnsureSuccessStatusCode();
        Assert.Equal(0, (await corrected.Content.ReadFromJsonAsync<AttendanceResponse>())!.LatenessMinutes);
        var history = (await _client.GetFromJsonAsync<ShiftHistoryResponse[]>(path + "/history", JsonOptions))!;
        Assert.Equal(["Created", "Published", "CheckedIn", "CheckedOut", "AttendanceCorrected"], history.Select(e => e.Event));
        Assert.Equal(anna.Id, history[2].ActorId);
        Assert.Equal("Управляющий Тест", history[^1].ActorName);
        Assert.Equal(fix.Reason, history[^1].Reason);
        Assert.Equal(12, history[^1].Before!.LatenessMinutes);
        Assert.Equal(start, history[^1].After.ActualStartUtc);

        var schedule = $"/api/v1/shops/{shop.Id}/shifts?from={Uri.EscapeDataString(start.AddHours(-1).ToString("O"))}" +
            $"&to={Uri.EscapeDataString(start.AddHours(7).ToString("O"))}";
        var colleagueEmail = "vera@coffee.test";
        (await _client.PostAsJsonAsync("/api/v1/employees", new CreateEmployeeRequest(
            "Вера", colleagueEmail, "+79999999003", Position.Barista, shop.Id, password), JsonOptions)).EnsureSuccessStatusCode();
        using var colleague = _factory.CreateClient();
        await _factory.LoginAsAsync(colleague, colleagueEmail, password);
        var visibleShift = Assert.Single((await colleague.GetFromJsonAsync<ShiftResponse[]>(schedule, JsonOptions))!);
        Assert.Equal(id, visibleShift.Id);
        Assert.Null(visibleShift.Attendance);
        var ownShift = Assert.Single((await barista.GetFromJsonAsync<ShiftResponse[]>(schedule, JsonOptions))!);
        Assert.Equal(start, ownShift.Attendance!.ActualStartUtc);
        var compact = Assert.Single((await colleague.GetFromJsonAsync<JsonElement[]>(schedule + "&compact=true"))!);
        Assert.False(compact.TryGetProperty("attendance", out _));
        Assert.False(compact.TryGetProperty("actualStartUtc", out _));
    }

    private static string CandidatesUrl(Guid shopId, DateTimeOffset start, DateTimeOffset end) =>
        $"/api/v1/shops/{shopId}/assignment-candidates?requiredPosition=Barista" +
        $"&startsAt={Uri.EscapeDataString(start.ToString("O"))}&endsAt={Uri.EscapeDataString(end.ToString("O"))}";

    private async Task<CoffeeShopResponse> CreateShopAsync(string name, string address)
    {
        var resp = await _client.PostAsJsonAsync(
            "/api/v1/shops",
            new CreateCoffeeShopRequest(name, address, "Europe/Moscow", new TimeOnly(8, 0), new TimeOnly(22, 0)),
            JsonOptions);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<CoffeeShopResponse>(JsonOptions))!;
    }

    private async Task<EmployeeResponse> CreateEmployeeAsync(
        string fullName,
        string email,
        string phone,
        Position position,
        Guid primaryShopId)
    {
        var resp = await _client.PostAsJsonAsync(
            "/api/v1/employees",
            new CreateEmployeeRequest(fullName, email, phone, position, primaryShopId),
            JsonOptions);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<EmployeeResponse>(JsonOptions))!;
    }
}
