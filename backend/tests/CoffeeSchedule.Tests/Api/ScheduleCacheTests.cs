using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace CoffeeSchedule.Tests.Api;

[Collection(nameof(PostgresFixture))]
public class ScheduleCacheTests(PostgresFixture postgres)
{
    [Theory]
    [InlineData("gzip")]
    [InlineData("br")]
    public async Task PersonalScheduleSupportsPrivateRevalidationAcrossEncodings(string encoding)
    {
        await using var app = new ApiTestWebApplicationFactory(postgres);
        using var client = app.CreateClient();
        await app.AuthenticateAsManagerAsync(client);
        const string path = "/api/v1/schedule/my";
        var plain = await client.GetAsync(path);
        plain.EnsureSuccessStatusCode();
        var tag = Assert.IsType<System.Net.Http.Headers.EntityTagHeaderValue>(plain.Headers.ETag);
        Assert.True(tag.IsWeak);
        Assert.True(plain.Headers.CacheControl?.Private);
        Assert.True(plain.Headers.CacheControl?.NoCache);
        client.DefaultRequestHeaders.AcceptEncoding.ParseAdd(encoding);
        var compressed = await client.GetAsync(path);
        Assert.Equal(tag, compressed.Headers.ETag);
        Assert.Contains(encoding, compressed.Content.Headers.ContentEncoding);
        using var stream = await compressed.Content.ReadAsStreamAsync();
        using Stream decoded = encoding == "br" ? new BrotliStream(stream, CompressionMode.Decompress) : new GZipStream(stream, CompressionMode.Decompress);
        using var reader = new StreamReader(decoded);
        Assert.Equal(await plain.Content.ReadAsStringAsync(), await reader.ReadToEndAsync());

        client.DefaultRequestHeaders.IfNoneMatch.ParseAdd("\"old\", " + tag.Tag);
        var cached = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.NotModified, cached.StatusCode);
        Assert.Empty(await cached.Content.ReadAsByteArrayAsync());
        Assert.Equal(tag, cached.Headers.ETag);
        client.DefaultRequestHeaders.Authorization = null;
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(path)).StatusCode);
    }

    [Fact]
    public async Task ShopScheduleChangesItsValidatorAndCompactViewOmitsPlannerFields()
    {
        await using var app = new ApiTestWebApplicationFactory(postgres);
        using var client = app.CreateClient();
        await app.AuthenticateAsManagerAsync(client);
        var created = await client.PostAsJsonAsync("/api/v1/shops", new { name = "Маяк", address = "Мира, 2", timeZoneId = "UTC", openingTime = "08:00", closingTime = "20:00" });
        created.EnsureSuccessStatusCode();
        var shopId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var path = $"/api/v1/shops/{shopId}/shifts?from=2027-01-01&to=2027-01-02&compact=true";
        var empty = await client.GetAsync(path);
        empty.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.IfNoneMatch.Add(empty.Headers.ETag!);
        Assert.Equal(HttpStatusCode.NotModified, (await client.GetAsync(path)).StatusCode);
        var shift = await client.PostAsJsonAsync("/api/v1/shifts", new
        {
            coffeeShopId = shopId,
            startsAt = "2027-01-01T08:00:00Z",
            endsAt = "2027-01-01T14:00:00Z",
            requiredPosition = "Barista",
            notes = "Для планирования"
        });
        shift.EnsureSuccessStatusCode();
        var changed = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        Assert.NotEqual(empty.Headers.ETag, changed.Headers.ETag);
        var row = (await changed.Content.ReadFromJsonAsync<JsonElement>())[0];
        Assert.Equal("Barista", row.GetProperty("requiredPosition").GetString());
        Assert.False(row.TryGetProperty("notes", out _));
        Assert.False(row.TryGetProperty("coffeeShopName", out _));
        client.DefaultRequestHeaders.IfNoneMatch.Clear();
        var shops = await client.GetAsync("/api/v1/schedule/my/shops");
        Assert.NotNull(shops.Headers.ETag);
        client.DefaultRequestHeaders.IfNoneMatch.ParseAdd("*");
        Assert.Equal(HttpStatusCode.NotModified, (await client.GetAsync("/api/v1/schedule/my/shops")).StatusCode);
        var employee = await client.PostAsJsonAsync("/api/v1/employees", new
        {
            fullName = "Анна Петрова",
            email = "anna@shop.example",
            phone = "+79991110001",
            position = "Barista",
            password = "TestPassword123!"
        });
        employee.EnsureSuccessStatusCode();
        await app.LoginAsAsync(client, "anna@shop.example", "TestPassword123!");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(path)).StatusCode);
    }
}
