import { useState, type FormEvent } from 'react';
import { Alert, Button, PasswordInput, TextInput } from '@mantine/core';
import { ArrowRight, ArrowLeft, CalendarDays } from 'lucide-react';
import { setSession, type Session } from '@/entities/session';
import { api } from '@/shared/api';
import { Brand } from '@/shared/ui';

export function LoginPage() {
  const [bootstrap, setBootstrap] = useState(false);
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
      setSession(await api<Session>(bootstrap ? '/auth/bootstrap' : '/auth/login', {
        method: 'POST', body: JSON.stringify(payload),
      }));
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
      <div className="cover-caption"><CalendarDays size={24} strokeWidth={1.5} /><span>Расписание<br />команды кофеен</span></div>
    </aside>
    <section className="login-form-panel">
      <form onSubmit={submit} className="login-form">
        <h1>{bootstrap ? 'Первый управляющий' : 'Вход в команду'}</h1>
        <p>{bootstrap ? 'Создайте учётную запись для новой сети кофеен.' : 'Используйте рабочую почту и пароль, которые вам выдал управляющий.'}</p>
        {error && <Alert color="red" role="alert">{error}</Alert>}
        {bootstrap && <>
          <TextInput required label="Имя и фамилия" name="fullName" autoComplete="name" maxLength={200} />
          <TextInput required label="Телефон" name="phone" type="tel" autoComplete="tel" placeholder="+7" />
        </>}
        <TextInput required label="Рабочая почта" type="email" autoComplete="username" placeholder="name@coffee.ru" value={email} onChange={e => setEmail(e.currentTarget.value)} />
        <PasswordInput required label="Пароль" autoComplete={bootstrap ? 'new-password' : 'current-password'} minLength={bootstrap ? 8 : 1} description={bootstrap ? 'Минимум 8 символов' : undefined} value={password} onChange={e => setPassword(e.currentTarget.value)} visibilityToggleButtonProps={{'aria-label':'Показать или скрыть пароль'}} />
        <Button className="login-submit" size="md" type="submit" rightSection={<ArrowRight size={17}/>} loading={busy}>{bootstrap ? 'Создать аккаунт' : 'Войти'}</Button>
        <button className="bootstrap-link" type="button" disabled={busy} onClick={switchMode}>{bootstrap ? <><ArrowLeft size={14} /> Вернуться ко входу</> : 'Первый запуск сети?'}</button>
      </form>
    </section>
  </main>;
}
