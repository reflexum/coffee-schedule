import { Button, Group, Modal, Stack, Text, Title } from '@mantine/core';
import { FileText, KeyRound, MapPinPlus, Store } from 'lucide-react';
import { MedicalSummary, useSession } from '@/entities/session';
import { PersonCard, Workplaces, type Employee, type CoffeeShop } from '@/entities/workforce';

interface Props {
  employee: Employee;
  shops: CoffeeShop[];
  canManage: boolean;
  onClose: () => void;
  onGrant: (employee: Employee) => void;
  onDocuments: (employee: Employee) => void;
  onPassword: (employee: Employee) => void;
}

export function EmployeeProfile({ employee, shops, canManage, onClose, onGrant, onDocuments, onPassword }: Props) {
  const me = useSession()?.employeeId === employee.id;
  const assigned = shops.filter(shop => employee.accessibleCoffeeShopIds.includes(shop.id));
  const canGrant = shops.some(shop => shop.isActive && !employee.accessibleCoffeeShopIds.includes(shop.id));
  return <Modal opened centered size={520} xOffset={8} title="Профиль сотрудника" onClose={onClose}
    closeButtonProps={{ 'aria-label': 'Закрыть профиль', size: 'lg' }}>
    <Stack gap="lg">
      <PersonCard person={employee} />
      {!employee.isActive && <Text c="dimmed" size="sm">Учётная запись неактивна</Text>}
      <Stack gap="sm">
        <Group gap="xs"><Store size={18}/><Title order={3} size="md">Кофейни</Title></Group>
        <Workplaces shops={assigned} primaryId={employee.primaryCoffeeShopId} />
        {canManage && canGrant && <Button variant="light" leftSection={<MapPinPlus size={17} />} onClick={() => onGrant(employee)}>
          Закрепить за кофейней
        </Button>}
      </Stack>
      {canManage && <Stack gap="xs">
        <Group gap="sm">
          <Title order={3} size="md">Медкнижка</Title>
          {employee.medical && <MedicalSummary medical={employee.medical} compact />}
        </Group>
        <Button leftSection={<FileText size={17} />} onClick={() => onDocuments(employee)}>Открыть документы</Button>
        <Button leftSection={<KeyRound size={17} />} variant="default" onClick={() => onPassword(employee)}>
          {me ? 'Перейти в мой профиль' : 'Задать пароль'}
        </Button>
      </Stack>}
    </Stack>
  </Modal>;
}
