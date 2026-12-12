using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SkiaSharp;

namespace CoffeeSchedule.Tests.Api;

[Collection(nameof(PostgresFixture))]
public class ProfileEndpointsTests(PostgresFixture postgres)
{
    private const string Profile = "/api/v1/profile/me";
    private const string Password = "InitialPassword123!";
    private const string BaristaEmail = "barista@example.test";

    [Fact]
    public async Task EmployeeUpdatesOnlyTheirName_AndPlannerAndLoginSeeIt()
    {
        await using var app = new ApiTestWebApplicationFactory(postgres);
        using var manager = app.CreateClient();
        var boss = await app.AuthenticateAsManagerAsync(manager);
        var (baristaId, shopId) = await CreateBaristaAsync(manager);
        using var barista = app.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await barista.GetAsync(Profile)).StatusCode);
        await app.LoginAsAsync(barista, BaristaEmail, Password);

        var initial = await barista.GetFromJsonAsync<JsonElement>(Profile);
        Assert.Equal(baristaId, initial.GetProperty("employeeId").GetGuid());
        Assert.Equal(BaristaEmail, initial.GetProperty("email").GetString());
        Assert.Equal("+79990000111", initial.GetProperty("phone").GetString());
        Assert.Equal(shopId, initial.GetProperty("primaryCoffeeShopId").GetGuid());
        var shop = Assert.Single(initial.GetProperty("shops").EnumerateArray());
        Assert.Equal(shopId, shop.GetProperty("id").GetGuid());
        Assert.Equal("Чайка", shop.GetProperty("name").GetString());
        Assert.Equal("Мира, 2", shop.GetProperty("address").GetString());
        Assert.Equal(JsonValueKind.Null, initial.GetProperty("avatar").ValueKind);
        Assert.False(initial.TryGetProperty("passwordHash", out _));

        var invalid = await barista.PatchAsJsonAsync(Profile, new { fullName = "   " });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        var update = await barista.PatchAsJsonAsync(Profile, new
        {
            fullName = "  Анна Лис  ",
            employeeId = boss.EmployeeId,
            position = "Manager"
        });
        update.EnsureSuccessStatusCode();
        var updated = await update.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Анна Лис", updated.GetProperty("fullName").GetString());
        Assert.Equal(shopId, Assert.Single(updated.GetProperty("shops").EnumerateArray()).GetProperty("id").GetGuid());
        Assert.Equal("Barista", updated.GetProperty("position").GetString());
        var bossProfile = await manager.GetFromJsonAsync<JsonElement>(Profile);
        Assert.Equal(boss.FullName, bossProfile.GetProperty("fullName").GetString());
        var candidate = await GetCandidateAsync(manager, shopId);
        Assert.Equal("Анна Лис", candidate.GetProperty("fullName").GetString());
        Assert.Equal("Анна Лис", (await app.LoginAsAsync(barista, BaristaEmail, Password)).FullName);
    }

    [Fact]
    public async Task OwnPasswordRequiresCurrentPasswordOnBothRoutes_AndManagerCanResetAnotherEmployee()
    {
        await using var app = new ApiTestWebApplicationFactory(postgres);
        using var manager = app.CreateClient();
        var boss = await app.AuthenticateAsManagerAsync(manager);
        var (id, _) = await CreateBaristaAsync(manager);
        using var barista = app.CreateClient();
        await app.LoginAsAsync(barista, BaristaEmail, Password);
        const string replacement = "Replacement123!";
        var ownPasswordRoute = $"/api/v1/employees/{id}/password";

        Assert.Equal(HttpStatusCode.BadRequest, (await barista.PutAsJsonAsync(Profile + "/password",
            new { currentPassword = "incorrect", newPassword = replacement })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await barista.PostAsJsonAsync(ownPasswordRoute, new { password = replacement })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await barista.PostAsJsonAsync($"/api/v1/employees/{boss.EmployeeId}/password",
            new { password = replacement })).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await barista.PutAsJsonAsync(Profile + "/password",
            new { currentPassword = Password, newPassword = replacement })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await barista.PostAsJsonAsync("/api/v1/auth/login", new { email = BaristaEmail, password = Password })).StatusCode);
        await app.LoginAsAsync(barista, BaristaEmail, replacement);
        (await manager.PostAsJsonAsync(ownPasswordRoute, new { password = Password })).EnsureSuccessStatusCode();
        await app.LoginAsAsync(barista, BaristaEmail, Password);
    }

    [Fact]
    public async Task AvatarIsNormalizedAndSharedWithPlanner_AndRejectedReplacementPreservesPhoto()
    {
        await using var app = new ApiTestWebApplicationFactory(postgres);
        using var manager = app.CreateClient();
        await app.AuthenticateAsManagerAsync(manager);
        var (baristaId, shopId) = await CreateBaristaAsync(manager);
        using var barista = app.CreateClient();
        await app.LoginAsAsync(barista, BaristaEmail, Password);

        const string png = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAE0lEQVR4nGOYLMZFEmIY1UALDQDQBFmBHDiLewAAAABJRU5ErkJggg==";
        var saved = await barista.PutAsJsonAsync(Profile + "/avatar", new { image = png });
        saved.EnsureSuccessStatusCode();
        var profile = await saved.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(shopId, Assert.Single(profile.GetProperty("shops").EnumerateArray()).GetProperty("id").GetGuid());
        var avatar = profile.GetProperty("avatar").GetString()!;
        const string jpegPrefix = "data:image/jpeg;base64,";
        Assert.StartsWith(jpegPrefix, avatar);
        using var normalized = SKBitmap.Decode(Convert.FromBase64String(avatar[jpegPrefix.Length..]));
        Assert.Equal(128, normalized.Width);
        Assert.Equal(128, normalized.Height);
        var candidate = await GetCandidateAsync(manager, shopId);
        Assert.Equal(avatar, candidate.GetProperty("avatar").GetString());
        var employees = await manager.GetFromJsonAsync<JsonElement>("/api/v1/employees");
        var listed = Assert.Single(employees.EnumerateArray(), e => e.GetProperty("id").GetGuid() == baristaId);
        Assert.Equal(avatar, listed.GetProperty("avatar").GetString());

        const string start = "2026-12-01T08:00:00Z";
        const string end = "2026-12-01T16:00:00Z";
        var draft = await manager.PostAsJsonAsync("/api/v1/shifts", new
        {
            coffeeShopId = shopId,
            startsAt = start,
            endsAt = end,
            assignedEmployeeId = baristaId,
            requiredPosition = "Barista"
        });
        draft.EnsureSuccessStatusCode();
        var shiftId = (await draft.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var schedule = $"/api/v1/shops/{shopId}/shifts?from={start}&to={end}";
        var planned = await manager.GetFromJsonAsync<JsonElement>(schedule);
        Assert.Equal(avatar, Assert.Single(planned.EnumerateArray()).GetProperty("assignedEmployeeAvatar").GetString());
        (await manager.PostAsync($"/api/v1/shifts/{shiftId}/publish", null)).EnsureSuccessStatusCode();

        using var oversized = new SKBitmap(4000, 3001, SKColorType.Gray8, SKAlphaType.Opaque);
        using var oversizedPng = oversized.Encode(SKEncodedImageFormat.Png, 100);
        foreach (var invalid in new[]
        {
            "", "!", Convert.ToBase64String("<svg/>"u8), png[..(png.Length / 2)],
            Convert.ToBase64String(oversizedPng.ToArray()), new string('A', 4 * 1024 * 1024 + 4)
        })
        {
            var response = await barista.PutAsJsonAsync(Profile + "/avatar", new { image = invalid });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
        var freshProfile = await barista.GetFromJsonAsync<JsonElement>(Profile);
        Assert.Equal(avatar, freshProfile.GetProperty("avatar").GetString());

        using var second = new SKBitmap(20, 40);
        second.Erase(SKColors.DarkBlue);
        using var webp = second.Encode(SKEncodedImageFormat.Webp, 90);
        var replacement = await barista.PutAsJsonAsync(Profile + "/avatar", new { image = Convert.ToBase64String(webp.ToArray()) });
        replacement.EnsureSuccessStatusCode();
        var newAvatar = (await replacement.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("avatar").GetString();
        Assert.NotEqual(avatar, newAvatar);
        var updatedCandidate = await GetCandidateAsync(manager, shopId);
        Assert.Equal(newAvatar, updatedCandidate.GetProperty("avatar").GetString());
        var published = await barista.GetFromJsonAsync<JsonElement>(schedule);
        Assert.Equal(newAvatar, Assert.Single(published.EnumerateArray()).GetProperty("assignedEmployeeAvatar").GetString());
    }

    [Fact]
    public async Task DocumentsArePrivateAndExpiredMedicalExamWarnsWithoutBlockingAssignment()
    {
        await using var app = new ApiTestWebApplicationFactory(postgres);
        using var manager = app.CreateClient();
        var boss = await app.AuthenticateAsManagerAsync(manager);
        var (id, shop) = await CreateBaristaAsync(manager);
        using var barista = app.CreateClient();
        await app.LoginAsAsync(barista, BaristaEmail, Password);
        const string me = "/api/v1/employees/me";
        var route = $"/api/v1/employees/{id}/documents";
        var blank = (await barista.GetFromJsonAsync<JsonElement>(me)).GetProperty("documents");
        Assert.Equal("Unknown", blank.GetProperty("medicalStatus").GetString());
        var data = new { medicalValidUntil = "2024-12-01", certificationLevel = " II ", lastDocumentCheck = "2024-11-01" };
        Assert.Equal(HttpStatusCode.Forbidden, (await barista.PutAsJsonAsync(route, data)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await barista.GetAsync($"/api/v1/employees/{boss.EmployeeId}/documents")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await manager.PutAsJsonAsync(route, data with { lastDocumentCheck = "9999-12-31" })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await manager.PutAsJsonAsync(route, data with { certificationLevel = new string('A', 101) })).StatusCode);
        (await manager.PutAsJsonAsync(route, data)).EnsureSuccessStatusCode();
        var documents = (await barista.GetFromJsonAsync<JsonElement>(me)).GetProperty("documents");
        Assert.Equal("Expired", documents.GetProperty("medicalStatus").GetString());
        Assert.Equal("II", documents.GetProperty("certificationLevel").GetString());

        // Midnight in this shop is 21:00 UTC. The last instant worked still falls on December 1.
        var request = new
        {
            coffeeShopId = shop,
            assignedEmployeeId = id,
            requiredPosition = "Barista",
            startsAt = "2024-12-01T18:00:00Z",
            endsAt = "2024-12-01T21:00:00Z"
        };
        var created = await manager.PostAsJsonAsync("/api/v1/shifts", request);
        created.EnsureSuccessStatusCode();
        var shift = await created.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(JsonValueKind.Null, shift.GetProperty("warnings").ValueKind);
        var updated = await manager.PutAsJsonAsync($"/api/v1/shifts/{shift.GetProperty("id").GetGuid()}", request with { endsAt = "2024-12-01T21:01:00Z" });
        updated.EnsureSuccessStatusCode();
        Assert.Contains("медосмотр", (await updated.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("warnings")[0].GetString());
        Assert.True((await GetCandidateAsync(manager, shop)).GetProperty("medicalExpired").GetBoolean());
    }

    private static async Task<(Guid EmployeeId, Guid ShopId)> CreateBaristaAsync(HttpClient manager)
    {
        var shop = await manager.PostAsJsonAsync("/api/v1/shops", new
        {
            name = "Чайка",
            address = "Мира, 2",
            timeZoneId = "Europe/Moscow",
            openingTime = "08:00:00",
            closingTime = "22:00:00"
        });
        shop.EnsureSuccessStatusCode();
        var shopId = (await shop.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var employee = await manager.PostAsJsonAsync("/api/v1/employees", new
        {
            fullName = "Анна",
            email = BaristaEmail,
            phone = "+79990000111",
            position = "Barista",
            primaryCoffeeShopId = shopId,
            password = Password
        });
        employee.EnsureSuccessStatusCode();
        return ((await employee.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid(), shopId);
    }

    private static async Task<JsonElement> GetCandidateAsync(HttpClient manager, Guid shopId)
    {
        var candidates = await manager.GetFromJsonAsync<JsonElement>(
            $"/api/v1/shops/{shopId}/assignment-candidates?startsAt=2026-12-01T08:00:00Z&endsAt=2026-12-01T16:00:00Z&requiredPosition=Barista");
        return Assert.Single(candidates.EnumerateArray());
    }
}
