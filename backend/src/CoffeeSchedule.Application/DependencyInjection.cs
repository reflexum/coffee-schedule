using CoffeeSchedule.Application.Auth;
using CoffeeSchedule.Application.CoffeeShops;
using CoffeeSchedule.Application.Employees;
using CoffeeSchedule.Application.Notifications;
using CoffeeSchedule.Application.Preferences;
using CoffeeSchedule.Application.Profile;
using CoffeeSchedule.Application.Reports;
using CoffeeSchedule.Application.Schedule;
using CoffeeSchedule.Application.Shifts;
using CoffeeSchedule.Application.Swaps;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CoffeeSchedule.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.TryAddSingleton(TimeProvider.System);
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        services.AddScoped<AuthService>();
        services.AddScoped<CoffeeShopService>();
        services.AddScoped<EmployeeService>();
        services.AddScoped<ShiftCorrectionContext>();
        services.AddScoped<ShiftAttendanceService>();
        services.AddScoped<ShiftService>();
        services.AddScoped<SwapService>();
        services.AddScoped<ShiftAssignmentService>();
        services.AddScoped<PreferenceService>();
        services.AddScoped<ProfileService>();
        services.AddScoped<ScheduleService>();
        services.AddScoped<INotificationService, ScheduleNotificationService>();
        services.AddScoped<INotificationSender, InboxNotificationSender>();
        services.AddScoped<NotificationInbox>();
        services.AddScoped<TimesheetService>();
        return services;
    }
}
