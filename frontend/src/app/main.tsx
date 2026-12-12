import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'dayjs/locale/ru';
import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@fontsource-variable/manrope';
import './styles.css';
import { restoreSession, watchSession } from '@/entities/session';
import { App } from './App';

await restoreSession();
watchSession();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
