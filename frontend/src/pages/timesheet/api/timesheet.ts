import { Capacitor } from '@capacitor/core';
import { queryOptions } from '@tanstack/react-query';
import type { CoffeeShop, Position } from '@/entities/workforce';
import { api } from '@/shared/api';

type ReportShop = Pick<CoffeeShop, 'id' | 'name' | 'timeZoneId'>;
export interface TimesheetRow {
  employeeId: string;
  fullName: string;
  position: Position;
  plannedHours: number;
  workedHours: number;
  overtimeHours: number;
  nightHours: number;
  holidayHours: number;
  lateCount: number;
  latenessMinutes: number;
}

export const reportShops = queryOptions({
  queryKey: ['report-shops'],
  queryFn: ({ signal }) => api<ReportShop[]>('/reports/timesheet/shops', { signal }),
});

interface ReportFilter { coffeeShopId: string; from: string; to: string }

function params(filter: ReportFilter) {
  return new URLSearchParams({ ...filter }).toString();
}

export function timesheetQuery(filter: ReportFilter) {
  return queryOptions({
    queryKey: ['timesheet', filter],
    enabled: !!filter.coffeeShopId && !!filter.from && !!filter.to,
    queryFn: ({ signal }) => api<{ employees: TimesheetRow[] }>('/reports/timesheet?' + params(filter), { signal }),
  });
}

export async function downloadTimesheet(filter: ReportFilter) {
  const csv = await api<string>('/reports/timesheet/export?' + params(filter), { headers: { Accept: 'text/csv' } });
  const data = '\ufeff' + csv.replace(/^\ufeff/, '');
  const name = `timesheet-${filter.coffeeShopId}-${filter.from}-${filter.to}.csv`;
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const file = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: 'Табель', dialogTitle: 'Сохранить или отправить табель', files: [file.uri] });
    return;
  }
  const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
