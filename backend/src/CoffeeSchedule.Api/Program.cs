using System.Text;
using System.Text.Json.Serialization;
using CoffeeSchedule.Api.Exceptions;
using CoffeeSchedule.Api.Filters;
using CoffeeSchedule.Api.Services;
using CoffeeSchedule.Application;
using CoffeeSchedule.Application.Abstractions;
using CoffeeSchedule.Application.Reports;
using CoffeeSchedule.Infrastructure;
using CoffeeSchedule.Infrastructure.Authentication;
using CoffeeSchedule.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOptions<CoffeeSchedule.Application.Shifts.AttendanceSettings>()
    .BindConfiguration("Attendance")
    .Validate(settings => settings.GraceMinutes >= 0, "Порог опоздания должен быть неотрицательным.").ValidateOnStart();

builder.Services.AddOptions<ReportSettings>().BindConfiguration("Reports", binder => binder.ErrorOnUnknownConfiguration = true)
    .Validate(r => r.Shops.All(s => Guid.TryParseExact(s.Key, "D", out _) && s.Value.NightStart != s.Value.NightEnd),
        "Для каждого календаря укажите UUID кофейни и различное начало и окончание ночного интервала.")
    .ValidateOnStart();
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();

var jwtOptions = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwtOptions.SigningKey) || jwtOptions.SigningKey.Length < 32)
{
    throw new InvalidOperationException("Параметр 'Jwt:SigningKey' должен содержать минимум 32 символа.");
}

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1)
        };
    });

builder.Services.AddAuthorization();
builder.Services.AddResponseCompression(options => options.EnableForHttps = true);

var webOrigins = builder.Configuration["CORS_ALLOWED_ORIGINS"]?
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) ?? [];
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
{
    if (webOrigins.Length > 0)
    {
        policy.WithOrigins(webOrigins);
    }
    else
    {
        policy.SetIsOriginAllowed(origin => Uri.TryCreate(origin, UriKind.Absolute, out var uri)
            && uri.IsLoopback && uri.Scheme is "http" or "https");
    }

    policy.AllowAnyHeader().AllowAnyMethod().WithExposedHeaders("ETag");
}));

builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = context =>
    {
        context.ProblemDetails.Extensions["traceId"] = context.HttpContext.TraceIdentifier;
    };
});
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services
    .AddControllers(options =>
    {
        options.Filters.Add<FluentValidationFilter>();
    })
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>("database", tags: ["ready"]);

var app = builder.Build();

if (app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (db.Database.IsRelational())
    {
        await db.Database.MigrateAsync();
    }
}

app.UseExceptionHandler();

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseRouting();
app.UseWhen(context => context.GetEndpoint()?.Metadata.GetMetadata<ScheduleResponseAttribute>() is not null,
    schedule => schedule.UseResponseCompression());
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });

app.MapControllers();

app.Run();

public partial class Program;
