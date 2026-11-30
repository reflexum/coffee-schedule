export function validateNewPassword(value: string) {
  return value.trim() && value.length >= 8 ? null : 'Введите пароль длиной от 8 символов';
}

export function confirmPassword(value: string, password: string) {
  return value && value === password ? null : 'Пароли должны совпадать';
}
