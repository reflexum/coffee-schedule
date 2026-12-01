using CoffeeSchedule.Domain.Exceptions;

namespace CoffeeSchedule.Application.Reports;

public readonly record struct WorkedTime(TimeSpan Total, TimeSpan Night, TimeSpan Holiday);

public sealed class TimesheetCalendar
{
    private readonly DateOnly _from;
    private readonly DateOnly _to;
    private readonly TimeZoneInfo _zone;
    private readonly ShopTimeRules _rules;

    public TimesheetCalendar(DateOnly from, DateOnly to, TimeZoneInfo zone, ShopTimeRules rules)
    {
        if (from > to || to.DayNumber - from.DayNumber > 365 || from.Year == 1 || to.Year == 9999)
            throw new DomainException("Укажите период от одного до 366 дней.");

        _from = from;
        _to = to;
        _zone = zone;
        _rules = rules;
        // Every supported local offset falls between -14 and +14 hours. Midnight itself
        // can be skipped or repeated, so the exact filter is applied in local time.
        EarliestUtc = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(14)).ToUniversalTime();
        LatestUtc = new DateTimeOffset(to.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(-14)).ToUniversalTime();
    }

    public DateTimeOffset EarliestUtc { get; }
    public DateTimeOffset LatestUtc { get; }

    public bool Contains(DateTimeOffset instant) =>
        Contains(DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, _zone).DateTime));

    private bool Contains(DateOnly date) => date >= _from && date <= _to;

    public WorkedTime Measure(DateTimeOffset start, DateTimeOffset end)
    {
        var cursor = start < EarliestUtc ? EarliestUtc : start.ToUniversalTime();
        var limit = end > LatestUtc ? LatestUtc : end.ToUniversalTime();
        var total = TimeSpan.Zero;
        var night = TimeSpan.Zero;
        var holiday = TimeSpan.Zero;

        while (cursor < limit)
        {
            var local = TimeZoneInfo.ConvertTime(cursor, _zone);
            var date = DateOnly.FromDateTime(local.DateTime);
            var clock = TimeOnly.FromDateTime(local.DateTime);
            // Keep each interval inside one civil date and one night/day band.
            var nextBoundary = TimeSpan.TicksPerDay - clock.Ticks;
            if (_rules.NightStart > clock) nextBoundary = Math.Min(nextBoundary, _rules.NightStart.Ticks - clock.Ticks);
            if (_rules.NightEnd > clock) nextBoundary = Math.Min(nextBoundary, _rules.NightEnd.Ticks - clock.Ticks);
            var ticks = Math.Min(nextBoundary, Math.Min((limit - cursor).Ticks, TimeSpan.TicksPerHour));
            var endOfSlice = cursor.AddTicks(ticks);
            if (_zone.GetUtcOffset(endOfSlice.AddTicks(-1)) != local.Offset)
                endOfSlice = FindOffsetChange(cursor, endOfSlice, local.Offset);

            var elapsed = endOfSlice - cursor;
            if (Contains(date))
            {
                total += elapsed;
                var isNight = _rules.NightStart < _rules.NightEnd
                    ? clock >= _rules.NightStart && clock < _rules.NightEnd
                    : clock >= _rules.NightStart || clock < _rules.NightEnd;
                if (isNight) night += elapsed;
                if (_rules.Holidays.Contains(date)) holiday += elapsed;
            }

            cursor = endOfSlice;
        }

        return new WorkedTime(total, night, holiday);
    }

    private DateTimeOffset FindOffsetChange(DateTimeOffset start, DateTimeOffset end, TimeSpan originalOffset)
    {
        while ((end - start).Ticks > 1)
        {
            var midpoint = start.AddTicks((end - start).Ticks / 2);
            if (_zone.GetUtcOffset(midpoint) == originalOffset) start = midpoint;
            else end = midpoint;
        }

        return end;
    }
}
