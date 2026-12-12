import { useEffect, useState } from 'react';
import { Alert, Button, Drawer, Group, Loader, Modal, Select, Text, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { DateTimePicker } from '@mantine/dates';
import { useForm } from '@mantine/form';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CircleAlert } from 'lucide-react';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { api, ApiError } from '@/shared/api';
import { compactLayoutQuery } from '@/shared/lib/layout';
import { readableTimeZone } from '@/shared/lib/time-zone';
import { positionLabels, type CoffeeShop, type Position } from '@/entities/workforce';
import { useSession } from '@/entities/session';
import { ShiftHistory } from './ShiftHistory';
import { AttendanceCorrection } from './AttendanceCorrection';
import { getCandidates } from '../model/assignment';
import { instant, pickerFormat } from '../model/shift-time';
import { shiftStatusLabels, type Shift } from '../model/shift';
import { CandidatePicker } from './CandidatePicker';
import styles from './editor.module.css';

interface EditorProps {
  shop: CoffeeShop;
  day: string;
  shift?: Shift;
  initialEmployeeId?: string;
  initialPosition?: Position;
  initialWindow?: { startTime: string; endTime: string };
  onClose: () => void;
  onChanged: (message: string, warnings?: string[] | null) => void;
}

const roleOptions = Object.entries(positionLabels).map(([value, label]) => ({ value, label }));

export function ShiftEditor({ shop, day, shift, initialPosition = 'Barista', initialWindow, initialEmployeeId, onClose, onChanged }: EditorProps) {
  const zone = readableTimeZone(shop.timeZoneId);
  const startTime = initialWindow ? initialWindow.startTime + ':00' : shop.openingTime.slice(0, 8);
  const endTime = initialWindow ? initialWindow.endTime + ':00' : shop.closingTime.slice(0, 8);
  const closingDay = endTime <= startTime ? format(addDays(parseISO(day), 1), 'yyyy-MM-dd') : day;
  const [pending, setPending] = useState<'save' | 'publish' | 'cancel' | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [openCalendar, setOpenCalendar] = useState<'startsAt' | 'endsAt' | null>(null);
  const [error, setError] = useState('');
  const compact = useMediaQuery(compactLayoutQuery);
  const shortViewport = useMediaQuery('(max-height: 34em)');
  const session = useSession();
  const started = !!shift?.attendance?.actualStartUtc;
  const readOnly = shift?.status === 'Cancelled';
  const isPublished = shift?.status === 'Published';
  const form = useForm({
    initialValues: {
      startsAt: shift ? formatInTimeZone(shift.startsAtUtc, zone, pickerFormat) : day + ' ' + startTime,
      endsAt: shift ? formatInTimeZone(shift.endsAtUtc, zone, pickerFormat) : closingDay + ' ' + endTime,
      requiredPosition: shift?.requiredPosition ?? initialPosition,
      // null waits for the author's availability check. An empty string means the draft is unassigned.
      employeeId: shift ? shift.assignedEmployeeId ?? '' : initialEmployeeId ? null : '',
      notes: shift?.notes ?? '',
    },
  });
  const { startsAt, endsAt, requiredPosition, employeeId } = form.values;
  const { setFieldValue } = form;
  const start = instant(startsAt, zone, shift?.startsAtUtc);
  const end = instant(endsAt, zone, shift?.endsAtUtc);
  const duration = start && end ? Date.parse(end) - Date.parse(start) : NaN;
  const validWindow = duration > 0 && duration <= 24 * 60 * 60 * 1000;
  const query = useQuery({
    queryKey: ['assignment-candidates', shop.id, start, end, requiredPosition, shift?.id],
    enabled: !!start && !!end && validWindow && !readOnly && !started,
    staleTime: 0,
    queryFn: ({ signal }) => getCandidates(shop.id, start!, end!, requiredPosition, shift?.id, signal),
  });
  const candidatesReady = validWindow && query.isSuccess && !query.isFetching && !query.isPlaceholderData;
  useEffect(() => {
    if (employeeId !== null || !candidatesReady) return;
    const author = query.data.find(person => person.employeeId === initialEmployeeId);
    setFieldValue('employeeId', author && author.busyShifts.length === 0 ? author.employeeId : '');
  }, [employeeId, candidatesReady, query.data, initialEmployeeId, setFieldValue]);
  const chosen = query.data?.find(p => p.employeeId === employeeId);
  const chosenAvailable = candidatesReady && !!chosen && chosen.busyShifts.length === 0;
  const assignmentValid = started || (employeeId === '' ? !isPublished : chosenAvailable);
  const canSave = !pending && !readOnly && validWindow && assignmentValid && (!shift || form.isDirty());

  function setBoundary(field: 'startsAt' | 'endsAt', value: string | null) {
    if (!value) return;
    if (field === 'startsAt' && startsAt.slice(0, 10) !== value.slice(0, 10)) {
      const daysForward = differenceInCalendarDays(parseISO(value.slice(0, 10)), parseISO(startsAt.slice(0, 10)));
      const newEndDay = format(addDays(parseISO(endsAt.slice(0, 10)), daysForward), 'yyyy-MM-dd');
      form.setValues({ startsAt: value, endsAt: newEndDay + endsAt.slice(10) });
      return;
    }
    form.setFieldValue(field, value);
  }

  async function save() {
    if (!canSave) return;
    setPending('save');
    setError('');
    try {
      const saved = await api<Shift>(shift ? '/shifts/' + shift.id : '/shifts', {
        method: shift ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...(shift ? {} : { coffeeShopId: shop.id }), startsAt: start, endsAt: end,
          requiredPosition, assignedEmployeeId: employeeId || null, notes: form.values.notes.trim() || null,
        }),
      });
      onChanged(shift ? 'Изменения сохранены' : 'Черновик смены создан', saved.warnings);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить смену.');
      if (reason instanceof ApiError && [409, 422].includes(reason.status)) void query.refetch();
    } finally {
      setPending(null);
    }
  }

  async function changeStatus(action: 'cancel' | 'publish') {
    if (!shift || pending) return;
    setPending(action);
    setError('');
    try {
      await api<Shift>('/shifts/' + shift.id + '/' + action, { method: 'POST' });
      onChanged(action === 'publish' ? 'Смена опубликована' : 'Смена отменена');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось изменить статус смены.');
    } finally {
      setPending(null);
    }
  }

  const disabled = readOnly || !!pending;
  const title = shift ? 'Смена · ' + shiftStatusLabels[shift.status] : 'Новая смена';
  const saveLabel = shift ? 'Сохранить изменения' : employeeId ? 'Создать смену' : 'Создать черновик';
  return <Drawer opened position={compact ? 'bottom' : 'right'} size={compact ? 'calc(100dvh - max(.5rem, env(safe-area-inset-top)))' : 'min(880px, 100%)'}
    closeOnEscape={openCalendar === null && !confirmCancel} onClose={() => { if (!pending) onClose(); }}
    title={title} closeButtonProps={{ 'aria-label': 'Закрыть редактор смены' }}
    classNames={{ content: styles.drawer, body: styles.body, header: styles.header, title: styles.title }}>
    <form className={styles.form} onSubmit={form.onSubmit(save)}>
      <div className={styles.scroll}>
        <div className={styles.context}><strong>{shop.name}</strong><span>{shop.address}</span><span>{zone}</span></div>
        <div className={styles.layout}>
          <div className={styles.fields}>
            <h3>Условия смены</h3>
            <div className={styles.dates}>
              {(['startsAt', 'endsAt'] as const).map(field => <DateTimePicker key={field}
                label={field === 'startsAt' ? 'Начало смены' : 'Окончание смены'}
                locale="ru" leftSection={<CalendarDays size={16}/>} valueFormat="D MMM YYYY, HH:mm"
                dropdownType={compact || shortViewport ? 'modal' : 'popover'}
                modalProps={{ centered: true, xOffset: 4, yOffset: 8, classNames: { body: styles.pickerBody },
                  title: field === 'startsAt' ? 'Начало смены' : 'Окончание смены',
                  withCloseButton: true, closeButtonProps: { 'aria-label': 'Закрыть календарь' } }}
                submitButtonProps={{ 'aria-label': 'Подтвердить дату и время' }}
                timePickerProps={{ withDropdown: true, hoursInputLabel: 'Часы', minutesInputLabel: 'Минуты',
                  popoverProps: { withinPortal: false, middlewares: { shift: { crossAxis: true } } } }}
                popoverProps={{ withinPortal: false }} onClick={() => setOpenCalendar(field)}
                onDropdownClose={() => setOpenCalendar(current => current === field ? null : current)}
                disabled={disabled || started} value={form.values[field]}
                onChange={value => setBoundary(field, value)}
                error={field === 'endsAt' && !validWindow ? 'Проверьте интервал. Смена может длиться до 24 часов.' : undefined}
              />)}
            </div>
            <Select label="Требуемая должность" allowDeselect={false} value={requiredPosition}
              data={roleOptions} disabled={disabled || started} onChange={value => { if (value) form.setFieldValue('requiredPosition', value as Position); }}/>
            <Textarea label="Комментарий к смене" autosize minRows={2} maxLength={500} disabled={disabled} {...form.getInputProps('notes')} />
          </div>
          <div className={styles.assignment}>
            <h3>Сотрудник на смену</h3>
            {readOnly || started ? <Text>{shift?.assignedEmployeeName || 'Без назначения'}</Text> : <>
              {!validWindow && <Text size="sm" c="dimmed">Укажите начало и окончание смены для подбора сотрудников.</Text>}
              {validWindow && query.isError && <Alert color="red" title="Не удалось проверить занятость" role="alert">
                {query.error.message}<div><Button type="button" size="compact-sm" variant="subtle" onClick={() => void query.refetch()}>Повторить</Button></div>
              </Alert>}
              {validWindow && (query.isPending || query.isFetching) && <Group gap="xs" role="status"><Loader size="xs"/><Text size="sm">Проверяем занятость и пожелания…</Text></Group>}
              {candidatesReady && employeeId !== null && <>
                {employeeId && !chosenAvailable && <Alert color="orange" mb="sm" role="alert">Прежнее назначение недоступно. Выберите другого сотрудника{isPublished ? '.' : ' или оставьте смену без назначения.'}</Alert>}
                <CandidatePicker candidates={query.data} selected={employeeId} zone={zone} disabled={!!pending}
                  allowUnassigned={!isPublished} onSelect={id => form.setFieldValue('employeeId', id)} />
              </>}
            </>}
          </div>
        </div>
        {shift && <>
          {isPublished && Date.parse(shift.startsAtUtc) <= Date.now() && <AttendanceCorrection shift={shift} zone={zone}
            canCorrect={session?.position === 'Manager'} onChanged={onChanged} />}
          <div className={styles.history}><ShiftHistory id={shift.id} zone={zone} /></div>
        </>}
      </div>
      {error && !confirmCancel && <div className={styles.feedback}>
        <Alert color="red" role="alert">{error}</Alert>
      </div>}
      {!readOnly && !started && !error && chosenAvailable && chosen.medicalExpired && <div role="status" className={styles.medicalWarning}>
        <CircleAlert size={17} />
        <span>На эту смену медосмотр просрочен. Назначение можно сохранить.</span>
      </div>}
      {!readOnly && <div className={styles.footer}>
        {shift && !started && <Button type="button" variant="subtle" color="red" disabled={!!pending || confirmCancel} aria-label="Отменить смену"
          onClick={() => { setError(''); setConfirmCancel(true); }}>{compact ? 'Отменить' : 'Отменить смену'}</Button>}
        <Group gap="xs">
          {shift?.status === 'Draft' && <Button type="button" variant="light" disabled={!!pending || !chosenAvailable || form.isDirty()}
            aria-label="Опубликовать смену" loading={pending === 'publish'} onClick={() => void changeStatus('publish')}>{compact ? 'Опубликовать' : 'Опубликовать смену'}</Button>}
          <Button type="submit" disabled={!canSave} loading={pending === 'save'} aria-label={saveLabel}>
            {compact && shift ? 'Сохранить' : saveLabel}
          </Button>
        </Group>
      </div>}
    </form>
    <Modal opened={confirmCancel} onClose={() => { if (!pending) setConfirmCancel(false); }} centered
      title="Отменить эту смену?" closeButtonProps={{ 'aria-label': 'Закрыть подтверждение' }}>
      <Text size="sm">Смена исчезнет из личного расписания и освободит время сотрудника.</Text>
      {error && <Alert mt="sm" color="red" role="alert">{error}</Alert>}
      <Group mt="md" justify="flex-end" gap="xs">
        <Button type="button" variant="default" disabled={!!pending} onClick={() => setConfirmCancel(false)}>Оставить</Button>
        <Button type="button" color="red" loading={pending === 'cancel'} onClick={() => void changeStatus('cancel')}>Да, отменить</Button>
      </Group>
    </Modal>
  </Drawer>;
}
