using CoffeeSchedule.Application.Reports;
using CoffeeSchedule.Domain.Exceptions;

namespace CoffeeSchedule.Tests.Domain;

public sealed class TimesheetCalendarTests
{
    [Theory]
    [InlineData(2025, 3, 30, 23, 7)]
    [InlineData(2025, 10, 26, 25, 9)]
    public void ClockChangesCountElapsedHoursAndBothOccurrencesOfNight(int year, int month, int day, int hours, int night)
    {
        var date = new DateOnly(year, month, day);
        var calendar = new TimesheetCalendar(date, date, TimeZoneInfo.FindSystemTimeZoneById("Europe/Berlin"),
            new ShopTimeRules { Holidays = [date] });
        var result = calendar.Measure(calendar.EarliestUtc.AddDays(-1), calendar.LatestUtc.AddDays(1));
        Assert.Equal(TimeSpan.FromHours(hours), result.Total);
        Assert.Equal(TimeSpan.FromHours(hours), result.Holiday);
        Assert.Equal(TimeSpan.FromHours(night), result.Night);
    }

    [Fact]
    public void SkippedCivilDateHasNoWorkEvenWhenUtcIntervalSpansIt()
    {
        var date = new DateOnly(2011, 12, 30);
        var calendar = new TimesheetCalendar(date, date, TimeZoneInfo.FindSystemTimeZoneById("Pacific/Apia"), new());
        Assert.Equal(TimeSpan.Zero, calendar.Measure(calendar.EarliestUtc, calendar.LatestUtc).Total);
    }

    [Fact]
    public void LocalRulesHandleNonHourOffsetAndAnIntervalWithinOneDay()
    {
        var date = new DateOnly(2025, 2, 1);
        var calendar = new TimesheetCalendar(date, date, TimeZoneInfo.FindSystemTimeZoneById("Asia/Kathmandu"),
            new ShopTimeRules { NightStart = new(0, 30), NightEnd = new(1, 45) });
        var start = new DateTimeOffset(2025, 2, 1, 0, 0, 0, TimeSpan.FromMinutes(345));
        Assert.Equal(new WorkedTime(TimeSpan.FromHours(2), TimeSpan.FromMinutes(75), TimeSpan.Zero),
            calendar.Measure(start.AddMinutes(-60), start.AddHours(2)));
        Assert.False(calendar.Contains(start.AddTicks(-1)));
        Assert.True(calendar.Contains(start));
        Assert.False(calendar.Contains(start.AddDays(1)));
    }

    [Fact]
    public void ReversedPeriodIsRejected()
    {
        var date = new DateOnly(2025, 2, 1);
        Assert.Throws<DomainException>(() => new TimesheetCalendar(date, date.AddDays(-1), TimeZoneInfo.Utc, new()));
    }
}
