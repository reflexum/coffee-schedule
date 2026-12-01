import { Stack, Text } from '@mantine/core';

export interface Attendance {
  actualStartUtc: string | null;
  actualEndUtc: string | null;
  latenessMinutes: number;
}

export function AttendanceSummary({ attendance, zone }: { attendance?: Attendance | null; zone: string }) {
  if (!attendance?.actualStartUtc) return null;
  const format = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return <Stack gap={2}>
    <Text size="sm">Приход · {format.format(new Date(attendance.actualStartUtc))}</Text>
    {attendance.actualEndUtc && <Text size="sm">Уход · {format.format(new Date(attendance.actualEndUtc))}</Text>}
    {attendance.latenessMinutes > 0 && <Text size="sm" c="orange.9">Опоздание · {attendance.latenessMinutes} мин</Text>}
  </Stack>;
}
