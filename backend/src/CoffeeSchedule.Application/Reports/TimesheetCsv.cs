using System.Globalization;
using System.Text;
using CoffeeSchedule.Domain.Enums;

namespace CoffeeSchedule.Application.Reports;

public static class TimesheetCsv
{
    public static byte[] Encode(Timesheet report)
    {
        var text = new StringBuilder("\uFEFFФИО,Должность,Плановые часы,Отработанные часы,Переработка (ч),Ночные часы,Праздничные часы,Опоздания,Минуты опоздания\r\n");
        foreach (var row in report.Employees)
        {
            var position = row.Position switch
            {
                Position.Manager => "Управляющий",
                Position.ShiftLead => "Менеджер смены",
                Position.Barista => "Бариста",
                Position.Trainee => "Стажёр",
                _ => throw new ArgumentOutOfRangeException(nameof(report))
            };
            text.Append(QuoteName(row.FullName)).Append(',').Append(position);
            text.Append(CultureInfo.InvariantCulture,
                $",{row.PlannedHours},{row.WorkedHours},{row.OvertimeHours},{row.NightHours},{row.HolidayHours},{row.LateCount},{row.LatenessMinutes}\r\n");
        }
        return Encoding.UTF8.GetBytes(text.ToString());
    }

    private static string QuoteName(string name)
    {
        var first = name.TrimStart().FirstOrDefault();
        if (first is '=' or '+' or '-' or '@' || (name.Length > 0 && char.IsControl(name[0]))) name = "'" + name;
        return "\"" + name.Replace("\"", "\"\"") + "\"";
    }
}
