import { Avatar } from '@mantine/core';

interface Props {
  name: string;
  photo?: string | null;
  size: number | string;
}

export function EmployeeAvatar({ name, photo, size }: Props) {
  return <Avatar component="span" name={name.trim().replace(/\s+/g, ' ')} src={photo} alt=""
    radius="50%" size={size} color="forest" aria-hidden="true" />;
}
