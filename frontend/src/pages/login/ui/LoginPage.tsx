import { Capacitor } from '@capacitor/core';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Checkbox, PasswordInput, TextInput } from '@mantine/core';
import { ArrowRight, ArrowLeft, LockKeyhole, Mail, Phone, UserRound } from 'lucide-react';
import { setSession, type Session } from '@/entities/session';
import { api } from '@/shared/api';
import { Brand } from '@/shared/ui';
import './login.css';

export function LoginPage() {
  const [bootstrap, setBootstrap] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const payload = bootstrap
      ? { email, password, fullName: fields.get('fullName'), phone: fields.get('phone') }
      : { email, password };
    setBusy(true);
    setError('');
    try {
      await setSession(await api<Session>(bootstrap ? '/auth/bootstrap' : '/auth/login', {
        method: 'POST', body: JSON.stringify(payload),
      }), remember);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось войти.');
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setBootstrap(!bootstrap);
    setPassword('');
    setError('');
  }

  return <main className="login-layout">
    <aside className="login-cover">
      <Brand />
      <div className="cover-art">
        <img src="/coffee-mascot.webp" width="1312" height="1199" alt="" />
        <p>Расписание<br />команды <span>кофеен<svg viewBox="0 0 200 15" fill="currentColor" aria-hidden>
          <path d="M4 9Q90-5 194 5Q204 8 195 11Q109 6 6 14Q-2 14 4 9" />
        </svg></span></p>
      </div>
    </aside>
    <section className="login-form-panel">
      <form onSubmit={submit} className="login-form">
        <header>
          <h1>{bootstrap ? 'Первый управляющий' : <>Вход в команду<svg viewBox="0 0 40 36" aria-hidden>
            <path d="M5 19Q7 7 11 3M15 24Q22 14 30 11M20 33Q31 29 37 29" />
          </svg></>}</h1>
          <p>{bootstrap ? 'Создайте учётную запись для новой сети кофеен.' : 'Введите рабочую почту и пароль, которые вам выдал управляющий.'}</p>
        </header>
        {error && <Alert color="red" role="alert">{error}</Alert>}
        {bootstrap && <>
          <TextInput required label="Имя и фамилия" name="fullName" autoComplete="name" maxLength={200} leftSection={<UserRound />} />
          <TextInput required label="Телефон" name="phone" type="tel" autoComplete="tel" placeholder="+7" leftSection={<Phone />} />
        </>}
        <TextInput required label="Рабочая почта" type="email" autoComplete="username" placeholder="name@coffee.ru"
          leftSection={<Mail />} value={email} onChange={event => setEmail(event.currentTarget.value)} />
        <PasswordInput required label="Пароль" autoComplete={bootstrap ? 'new-password' : 'current-password'}
          minLength={bootstrap ? 8 : 1} description={bootstrap ? 'Минимум 8 символов' : undefined}
          leftSection={<LockKeyhole />} placeholder={bootstrap ? 'Придумайте пароль' : 'Введите пароль'}
          value={password} onChange={event => setPassword(event.currentTarget.value)}
          visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть пароль' }} />
        {!Capacitor.isNativePlatform() && <Checkbox label="Запомнить меня" checked={remember}
          onChange={event => setRemember(event.currentTarget.checked)} />}
        <Button className="login-submit" size="md" type="submit" rightSection={<ArrowRight size={19} />} loading={busy}>
          {bootstrap ? 'Создать аккаунт' : 'Войти'}
        </Button>
        <button className="bootstrap-link" type="button" disabled={busy} onClick={switchMode}>
          {bootstrap ? <><ArrowLeft size={16} /> Вернуться ко входу</> : 'Первый запуск сети?'}
        </button>
      </form>
    </section>
  </main>;
}
