import { useState } from 'react';
import { Alert, Button, Group, Loader, Paper, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQuery } from '@tanstack/react-query';
import { endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { Download } from 'lucide-react';
import { positionLabels } from '@/entities/workforce';
import { calendarWeek, shopToday } from '@/shared/lib/calendar-week';
import { compactLayoutQuery } from '@/shared/lib/layout';
import { readableTimeZone } from '@/shared/lib/time-zone';
import { downloadTimesheet, reportShops, timesheetQuery, type TimesheetRow } from '../api/timesheet';

const measures = [
  ['План, ч', 'plannedHours'], ['Факт, ч', 'workedHours'], ['Переработка, ч', 'overtimeHours'],
  ['Ночные, ч', 'nightHours'], ['Праздничные, ч', 'holidayHours'], ['Опоздания', 'lateCount'],
  ['Опоздание, мин', 'latenessMinutes'],
] as const;
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function Rows({ employees, compact }: { employees: TimesheetRow[]; compact: boolean }) {
  if (!employees.length) return <Text c="dimmed">За этот период смен нет.</Text>;
  if (compact) return <Stack gap="sm">{employees.map(row => <Paper key={row.employeeId} withBorder p="md" radius="md">
    <Text fw={700}>{row.fullName}</Text><Text c="dimmed" size="sm">{positionLabels[row.position]}</Text>
    <SimpleGrid cols={2} mt="sm" component="dl" style={{ marginBottom: 0 }}>
      {measures.map(([label, key]) => <div key={key}><Text component="dt" size="xs" c="dimmed">{label}</Text>
        <Text component="dd" m={0} fw={600}>{number.format(row[key])}</Text></div>)}
    </SimpleGrid>
  </Paper>)}</Stack>;
  return <Table.ScrollContainer minWidth={720}><Table aria-label="Часы сотрудников" verticalSpacing="sm">
    <Table.Thead><Table.Tr><Table.Th>Сотрудник</Table.Th>{measures.map(([label]) => <Table.Th key={label}>{label}</Table.Th>)}</Table.Tr></Table.Thead>
    <Table.Tbody>{employees.map(row => <Table.Tr key={row.employeeId}><Table.Td>
      <Text fw={600}>{row.fullName}</Text><Text c="dimmed" size="sm">{positionLabels[row.position]}</Text></Table.Td>
      {measures.map(([, key]) => <Table.Td key={key}>{number.format(row[key])}</Table.Td>)}</Table.Tr>)}</Table.Tbody>
  </Table></Table.ScrollContainer>;
}

export function TimesheetPage() {
  const compact = useMediaQuery(compactLayoutQuery) ?? false;
  const shops = useQuery(reportShops);
  const [selectedId, selectShop] = useState<string | null>(null);
  const shop = shops.data?.find(s => s.id === selectedId) ?? shops.data?.[0];
  const [period, setPeriod] = useState('week');
  const [anchor, setAnchor] = useState<string | null>(null);
  const [range, setRange] = useState<[string | null, string | null]>([null, null]);
  const date = anchor ?? shopToday(readableTimeZone(shop?.timeZoneId ?? 'UTC'));
  const week = calendarWeek(date);
  const monthDate = parseISO(date);
  const [from, to] = period === 'range' ? range : period === 'week' ? [week[0], week[6]]
    : [format(startOfMonth(monthDate), 'yyyy-MM-dd'), format(endOfMonth(monthDate), 'yyyy-MM-dd')];
  const filter = { coffeeShopId: shop?.id ?? '', from: from ?? '', to: to ?? '' };
  const report = useQuery(timesheetQuery(filter));
  const download = useMutation({ mutationFn: downloadTimesheet });
  const popover = compact ? 'modal' : 'popover';

  return <Stack gap="lg">
    <Group justify="space-between"><Title order={1}>Табель</Title>
      <Button variant="light" leftSection={<Download size={16} />} disabled={!report.data}
        loading={download.isPending} onClick={() => download.mutate(filter)}>Скачать CSV</Button></Group>
    {shops.isLoading && <Loader aria-label="Загрузка кофеен" />}
    {shops.error && <Alert color="red" role="alert">{shops.error.message}</Alert>}
    {shops.data?.length === 0 && <Text c="dimmed">В сети пока нет кофеен.</Text>}
    {shop && <>
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md" style={{ alignItems: 'end' }}>
        <Select label="Кофейня" value={shop.id} allowDeselect={false} onChange={selectShop}
          data={shops.data?.map(s => ({ value: s.id, label: s.name }))} />
        <SegmentedControl aria-label="Длительность периода" value={period} onChange={setPeriod}
          data={[{ label: 'Неделя', value: 'week' }, { label: 'Месяц', value: 'month' }, { label: 'Период', value: 'range' }]} />
        {period === 'range' ? <DatePickerInput type="range" allowSingleDateInRange label="Даты табеля"
          value={range} onChange={setRange} dropdownType={popover} valueFormat="DD.MM.YYYY" placeholder="Начало и конец" />
          : <DatePickerInput label={period === 'week' ? 'День недели' : 'День месяца'} value={date}
            onChange={setAnchor} dropdownType={popover} valueFormat="DD.MM.YYYY" />}
      </SimpleGrid>
      {from && to && <Text size="sm" c="dimmed">{format(parseISO(from), 'dd.MM.yyyy')} — {format(parseISO(to), 'dd.MM.yyyy')} · {shop.timeZoneId}</Text>}
      {report.isLoading && <Loader aria-label="Загрузка табеля" />}
      {report.error && <Alert color="red" role="alert">{report.error.message}</Alert>}
      {report.data && <Rows employees={report.data.employees} compact={compact} />}
      {download.error && <Alert color="red" role="alert">{download.error.message}</Alert>}
    </>}
  </Stack>;
}
