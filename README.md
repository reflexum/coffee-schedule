# CoffeeSchedule

CoffeeSchedule помогает составлять расписание для сети кофеен. Управляющий планирует и публикует смены с учётом пожеланий и занятости. Сотрудник подаёт пожелания и просматривает опубликованное расписание с телефона или компьютера.

Основной способ отслеживания прогресса и задач — [Issues](https://github.com/reflexum/coffee-schedule/issues) и доска [Projects](https://github.com/orgs/reflexum/projects).  
Правила командной разработки описаны в [CONTRIBUTING.md](CONTRIBUTING.md), шаблон для оформления изменений — в [.github/pull_request_template.md](.github/pull_request_template.md).

## Запуск всей системы

Docker Compose запускает PostgreSQL 17, API на .NET 10 и nginx с веб-клиентом. Для запуска нужны Docker с Compose v2.22+ и Git. Команды выполняются из корня клона.

```bash
git clone https://github.com/reflexum/coffee-schedule.git
cd coffee-schedule
```

Перед первым запуском создайте `.env` со случайным паролем PostgreSQL и ключом подписи JWT. Для генерации нужен OpenSSL.

```sh
(umask 077; set -C; printf 'POSTGRES_PASSWORD=%s\nJWT_SIGNING_KEY=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env)
```

### Готовые образы из GHCR

```sh
docker compose up --pull always -d --wait
```

Compose скачивает публичные образы для Linux/amd64 — `ghcr.io/reflexum/coffee-schedule-backend` и `ghcr.io/reflexum/coffee-schedule-frontend`. По умолчанию используется `latest` последнего релиза. В `.env` можно задать `IMAGE_TAG=0.1.0` для конкретного релиза, `IMAGE_TAG=main` для сборки основной ветки или тег вида `pr-<номер>` для PR из ветки этого репозитория. Для другой архитектуры используйте сборку из исходников.

### Сборка обоих образов из исходников

```sh
docker compose -f docker-compose.yml -f docker-compose.build.yml up --build -d --wait
```

Оба варианта применяют миграции при старте. Веб-клиент открывается на [localhost:8080](http://localhost:8080) и обращается к API на порту 5118. На новой базе выберите «Первый запуск сети?», введите ФИО, телефон, почту и пароль управляющего. После входа откройте «Команда», чтобы добавить кофейню и сотрудников.

### Проверка и остановка

```sh
docker compose ps
curl -fsS http://localhost:5118/health/ready
```

Ответ `Healthy` подтверждает, что API подключился к PostgreSQL. Команда `docker compose down` останавливает все три сервиса и сохраняет данные. При следующем запуске войдите под созданной учётной записью.

Для прогона на отдельной базе выполните `scripts/smoke-compose.sh --build` (локальная сборка) или `scripts/smoke-compose.sh` (GHCR). Скрипту нужны Bash, curl, jq и OpenSSL. Он выбирает свободные порты, создаёт управляющего, пересоздаёт контейнеры, проверяет повторный вход и удаляет свой тестовый том. Если вы вручную подняли тестовый стек с `docker compose -p coffee-test …`, удаление **его контейнеров и данных** выполняется командой `docker compose -p coffee-test down --volumes`.

### Параметры запуска

| Переменная в `.env` | Назначение |
| --- | --- |
| `WEB_PORT` | Порт веб-клиента, по умолчанию `8080`. |
| `API_PORT` | Порт API, по умолчанию `5118`. При смене порта задайте `VITE_API_ORIGIN` и соберите фронтенд. |
| `WEB_BIND_ADDRESS` | Интерфейс для веб-клиента и API, по умолчанию `127.0.0.1`. |
| `CORS_ALLOWED_ORIGINS` | Адреса веб-клиента, через запятую, без пути и завершающего слеша. По умолчанию разрешены loopback-адреса. |
| `VITE_API_ORIGIN` | Адрес API для сборки фронтенда из исходников. Готовый веб-клиент по умолчанию использует хост страницы и порт `5118`. |
| `POSTGRES_CONNECTION_STRING` | Полная строка подключения API к другой базе. По умолчанию используется сервис `postgres` и пароль из `POSTGRES_PASSWORD`. |
| `JWT_SIGNING_KEY` | Секрет подписи сессий API. Хранится на сервере и передаётся при запуске. |

Для доступа из локальной сети укажите LAN-адрес компьютера в `WEB_BIND_ADDRESS` и адрес веб-клиента в `CORS_ALLOWED_ORIGINS`. Для сборки Capacitor укажите HTTPS-адрес API, доступный с телефона, в `VITE_NATIVE_API_ORIGIN`. Локальный вариант с ADB, а также запуск Android и iOS описаны в [инструкции мобильного клиента](frontend/README.md).

## Структура репозитория

- [backend/](backend/) — API на .NET, доменная модель, миграции и тесты.
- [frontend/](frontend/) — приложение для сотрудника и управляющего на React и Mantine. Клиент организован по Feature-Sliced Design. Мобильные версии используют Capacitor.

## Статус проекта

Система поддерживает планирование и публикацию расписания, пожелания сотрудников и согласование обмена сменами между бариста.

## Реализация и архитектурный план

### Реализовано
- Архитектура решения на .NET 10 LTS (`Domain`, `Application`, `Infrastructure`, `Api`, `Tests`).
- Доменные сущности кофеен, сотрудников, ролей (`Manager`, `ShiftLead`, `Barista`, `Trainee`), смен и пожеланий.
- EF Core с миграциями под PostgreSQL 17. Ограничение на пересечение смен использует расширение `btree_gist`, которое устанавливает миграция `PreventOverlappingEmployeeShifts`.
- Глобальный обработчик исключений (`RFC 7807 ProblemDetails`) и автоматическая валидация запросов через `FluentValidation`.
- JWT-аутентификация (`POST /api/v1/auth/bootstrap`, `POST /api/v1/auth/login`) и ролевой доступ.
- Управление сменами (`/api/v1/shifts`, `/api/v1/shops/{shopId}/shifts`, `/api/v1/shops/{shopId}/schedule/publish`) с проверкой пересечений по всей сети.
- Подбор кандидатов (`/api/v1/shops/{shopId}/assignment-candidates`) по кофейне, должности и интервалу смены. Управляющий и менеджер смены видят пересекающиеся назначения и пожелания сотрудников.
- Подача пожеланий по сменам (`/api/v1/preferences/my`, `/api/v1/shops/{shopId}/preferences`) и предупреждения о недоступности.
- Бариста и стажёры видят свои смены и график закреплённых кофеен. На телефоне доступны дни недели, на компьютере — недельная сетка.
- Колокольчик открывает личные уведомления о назначении, изменении и отмене опубликованной смены. После решения по обмену оба бариста видят результат. Отметка о прочтении сохраняется на всех устройствах сотрудника.
- В «Графике кофейни» бариста выбирает смену коллеги и предлагает свою. Коллега отвечает в разделе «Обмены», управляющий принимает решение в планировании. При одобрении оба личных расписания обновляются одновременно.
- В личном профиле можно поменять ФИО, пароль и фотографию. При назначении смены управляющий видит рядом с именем сотрудника его фото или инициалы.
- Проверки состояния `/health` (liveness) и `/health/ready` (readiness с проверкой БД).
- Доменные unit-тесты и интеграционные HTTP-тесты на xUnit и `WebApplicationFactory`.

### В планах (v2 и v3)
- Аудит истории изменений расписания (`#11`).
- Фиксация фактического времени (check-in / check-out) и опозданий (`#12`).
- Табель отработанного времени и экспорт статистики в CSV (`#14`, `#15`).
- Контроль медосмотров и аттестаций сотрудников (`#16`), HTTP-кэширование (`#17`).

## Стек технологий

- .NET 10 LTS (C# 14)
- ASP.NET Core Web API (JWT Bearer, `IExceptionHandler`, `ProblemDetails`)
- Entity Framework Core 10 + Npgsql (PostgreSQL 17)
- FluentValidation
- React, TypeScript, Mantine и Capacitor
- Vitest, Testing Library и Playwright
- xUnit, `Microsoft.AspNetCore.Mvc.Testing` и Testcontainers для PostgreSQL
- GitHub Actions (CI)

## Разработка без пересборки контейнеров

Для горячей перезагрузки установите .NET 10 SDK и Node.js 24 с npm. Подготовьте `.env`, как показано выше. Запустите только базу с портом на loopback и API из исходников.

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up postgres -d --wait
. ./.env
ConnectionStrings__Postgres="Host=127.0.0.1;Port=${POSTGRES_PORT:-5432};Database=coffeeschedule;Username=coffeeschedule;Password=$POSTGRES_PASSWORD" \
  Jwt__SigningKey="$JWT_SIGNING_KEY" Database__MigrateOnStartup=true \
  dotnet run --project backend/src/CoffeeSchedule.Api
```

Во втором терминале запустите клиент и откройте адрес Vite. Браузер обращается к API на `http://localhost:5118`.

```sh
cd frontend
npm ci
npm run dev
```

## Как участвовать

Порядок выбора задач, ветвления и прохождения код-ревью описан в [CONTRIBUTING.md](CONTRIBUTING.md).

При чтении расписания API поддерживает gzip и Brotli. Личное расписание, список закреплённых кофеен и график кофейни возвращают приватный `ETag`. Клиент может передать его в `If-None-Match` и получить `304`, если содержимое совпадает. График коллег запрашивает `GET /api/v1/shops/{id}/shifts?status=Published&compact=true` с границами периода `from` и `to`. В ответ входят только время, должность и данные исполнителя для календаря.

### Табель и выгрузка CSV

Управляющий открывает «Табель», выбирает кофейню и неделю, месяц или произвольный период до 366 дней. Кнопка «Скачать CSV» сохраняет файл в браузере или открывает системное меню передачи файла на телефоне. Даты относятся к часовому поясу выбранной кофейни. Закрытые фактические интервалы дают отработанные часы, опоздание учитывается в дату планового начала смены. Округление до сотых часа выполняется после суммирования времени сотрудника.

Для интеграций доступны `GET /api/v1/reports/timesheet` и `GET /api/v1/reports/timesheet/export`. Обе ручки принимают `coffeeShopId`, `from` и `to` (включительные даты в формате `yyyy-MM-dd`). Список кофеен для табеля возвращает `GET /api/v1/reports/timesheet/shops`. Все три запроса требуют Bearer-токен управляющего или администратора отчётов.

Оператор назначает администраторов отчётов по ID действующих сотрудников в настройках API. По умолчанию список пуст. Ночной интервал по умолчанию длится с 22:00 до 06:00, список праздничных дат пуст. Чтобы изменить календарь отдельной кофейни, задайте ночной интервал и даты в секции `Reports:Shops:<UUID кофейни>`. Для запуска через Compose укажите переменные в отдельном файле.

```yaml
services:
  backend:
    environment:
      Reports__AdministratorEmployeeIds__0: "<UUID сотрудника>"
      Reports__Shops__<UUID кофейни>__NightStart: "23:00"
      Reports__Shops__<UUID кофейни>__NightEnd: "07:00"
      Reports__Shops__<UUID кофейни>__Holidays__0: "2027-01-01"
```

Сохраните эти параметры в `compose.reports.yml`, подставьте UUID из ответов API команды и примените их командой `docker compose -f docker-compose.yml -f compose.reports.yml up -d backend`. Изменённый календарь применяется при следующем формировании табеля, в том числе за прошлые периоды.
