using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Reports;
using CoffeeSchedule.Domain.Entities;
using CoffeeSchedule.Domain.Enums;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace CoffeeSchedule.Tests.Api;

[Collection(nameof(PostgresFixture))]
public sealed class TimesheetEndpointsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };
    private const string Root = "/api/v1/reports/timesheet";
    private readonly CoffeeShop _shop = CoffeeShop.Create("У вокзала", "Мира, 2", "Asia/Yekaterinburg", new(6, 0), new(23, 0));
    private readonly Employee _manager = Person("Управляющий", Position.Manager, 1);
    private readonly Employee _admin = Person("Администратор отчётов", Position.Barista, 2);
    private readonly Employee _lead = Person("Менеджер смены", Position.ShiftLead, 3);
    private readonly Employee _anna = Person("Анна \"Аня\", Петрова", Position.Barista, 4);
    private readonly Employee _other = Person("=SUM(1,2)", Position.Trainee, 5);
    private readonly ApiTestWebApplicationFactory _baseFactory = new(postgres);
    private WebApplicationFactory<Program> _factory = null!;
    private AsyncServiceScope _scope;
    private AppDbContext _db = null!;
    private string Query => $"?coffeeShopId={_shop.Id}&from=2025-02-02&to=2025-02-02";

    public async Task InitializeAsync()
    {
        _factory = _baseFactory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Reports:AdministratorEmployeeIds:0", _admin.Id.ToString());
            builder.UseSetting($"Reports:Shops:{_shop.Id}:NightStart", "23:00");
            builder.UseSetting($"Reports:Shops:{_shop.Id}:NightEnd", "03:30");
            builder.UseSetting($"Reports:Shops:{_shop.Id}:Holidays:0", "2025-02-02");
        });
        _scope = _factory.Services.CreateAsyncScope();
        _db = _scope.ServiceProvider.GetRequiredService<AppDbContext>();
        _db.AddRange(_shop, _manager, _admin, _lead, _anna, _other);
        await _db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        await _scope.DisposeAsync();
        await _factory.DisposeAsync();
        await _baseFactory.DisposeAsync();
    }

    [Fact]
    public async Task LocalPeriodIncludesOnlyPublishedPlansAndCompletedFactsForThisShop()
    {
        var otherShop = CoffeeShop.Create("Парк", "Мира, 3", "UTC", new(6, 0), new(21, 0));
        _db.Add(otherShop);
        var start = new DateTimeOffset(2025, 2, 1, 22, 0, 0, TimeSpan.FromHours(5));
        var overnight = AddShift(_anna, _shop, start, 6);
        overnight.CorrectAttendance(start.AddMinutes(30), start.AddHours(8.5), start.AddDays(2), 5);
        var open = AddShift(_anna, _shop, start.AddHours(14), 4);
        open.CheckIn(open.StartsAtUtc.AddMinutes(10), 5);
        var delayed = AddShift(_other, _shop, start.AddHours(-2), 1);
        delayed.CorrectAttendance(start.AddHours(2), start.AddHours(3), start.AddDays(2), 5);
        AddShift(_manager, _shop, start.AddHours(12), 2, false);
        AddShift(_admin, _shop, start.AddHours(12), 2).Cancel();
        AddShift(_lead, otherShop, start.AddHours(12), 2);
        await _db.SaveChangesAsync();

        using var client = Client(_manager);
        var report = await client.GetFromJsonAsync<Timesheet>(Root + Query, Json);
        Assert.NotNull(report);
        Assert.Equal(2, report.Employees.Count);
        Assert.Equal(new TimesheetRow(_anna.Id, _anna.FullName, Position.Barista, 8, 6.5m, 2, 3.5m, 6.5m, 1, 10),
            Assert.Single(report.Employees, row => row.EmployeeId == _anna.Id));
        Assert.Equal(new TimesheetRow(_other.Id, _other.FullName, Position.Trainee, 0, 1, 0, 1, 1, 0, 0),
            Assert.Single(report.Employees, row => row.EmployeeId == _other.Id));

        var response = await client.GetAsync(Root + "/export" + Query);
        response.EnsureSuccessStatusCode();
        Assert.Equal("text/csv", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains("2025-02-02", response.Content.Headers.ContentDisposition?.FileName);
        var csv = Encoding.UTF8.GetString(await response.Content.ReadAsByteArrayAsync());
        Assert.StartsWith("\uFEFFФИО,Должность,", csv);
        Assert.Contains("\"Анна \"\"Аня\"\", Петрова\",Бариста,8,6.5,2,3.5,6.5,1,10\r\n", csv);
        Assert.Contains("\"'=SUM(1,2)\",Стажёр,0,1,0,1,1,0,0\r\n", csv);
    }

    [Fact]
    public async Task ReportingPrivilegeWorksIndependentlyOfJobAndRequiresActiveEmployment()
    {
        using var admin = Client(_admin);
        var profile = await admin.GetFromJsonAsync<JsonElement>("/api/v1/profile/me");
        Assert.True(profile.GetProperty("canViewTimesheet").GetBoolean());
        var shops = await admin.GetFromJsonAsync<ReportShop[]>(Root + "/shops");
        Assert.Equal(_shop.Id, Assert.Single(shops!).Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/v1/employees")).StatusCode);

        using var anon = _factory.CreateClient();
        using var lead = Client(_lead);
        using var barista = Client(_anna);
        foreach (var route in new[] { Root + Query, Root + "/export" + Query, Root + "/shops" })
        {
            Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync(route)).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(route)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await lead.GetAsync(route)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await barista.GetAsync(route)).StatusCode);
        }
        var empty = await admin.GetStringAsync(Root + "/export" + Query);
        Assert.Single(empty.Split("\r\n", StringSplitOptions.RemoveEmptyEntries));
        _admin.Deactivate();
        await _db.SaveChangesAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync(Root + "/export" + Query)).StatusCode);
    }

    private static Employee Person(string name, Position position, int number) =>
        Employee.Create(name, $"person{number}@coffee.test", $"+7999000000{number}", position);

    private Shift AddShift(Employee employee, CoffeeShop shop, DateTimeOffset start, int hours, bool publish = true)
    {
        var shift = Shift.Create(shop.Id, start, start.AddHours(hours), employee.Position, employee.Id);
        if (publish) shift.Publish();
        _db.Add(shift);
        return shift;
    }

    private HttpClient Client(Employee employee)
    {
        var client = _factory.CreateClient();
        var token = _scope.ServiceProvider.GetRequiredService<IJwtTokenGenerator>().GenerateToken(employee);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }
}
