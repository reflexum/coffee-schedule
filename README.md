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

Для новой базы создайте локальный `.env` со случайными паролем PostgreSQL и ключом подписи JWT. Команда использует OpenSSL и сохраняет уже существующий файл.

```sh
(umask 077; set -C; printf 'POSTGRES_PASSWORD=%s\nJWT_SIGNING_KEY=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env)
```

Если том `pgdata` уже содержит вашу базу, укажите её действующий пароль в `POSTGRES_PASSWORD`. При переходе со старого локального запуска пароль по умолчанию был `coffeeschedule`. Добавьте в `.env` ключ `JWT_SIGNING_KEY` длиной от 32 символов.

### Готовые образы из GHCR

```sh
docker compose up --pull always -d --wait
```

Compose скачивает образы для Linux/amd64 — `ghcr.io/reflexum/coffee-schedule-backend` и `ghcr.io/reflexum/coffee-schedule-frontend`. Для другой архитектуры используйте сборку из исходников ниже. Для проверки конкретной ревизии запишите в `.env` строку `IMAGE_TAG=<полный SHA коммита main>`. По умолчанию используется `latest`.

При публикации первого релиза администратор открывает оба пакета в организации Reflexum и выставляет **Package settings → Change visibility → Public**. После этого анонимную загрузку и запуск можно проверить командой `DOCKER_CONFIG="$(mktemp -d)" IMAGE_TAG="$(git rev-parse HEAD)" scripts/smoke-compose.sh`. [Настройки видимости пакетов GitHub](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility#configuring-visibility-of-packages-for-an-organization).

### Сборка обоих образов из исходников

```sh
docker compose -f docker-compose.yml -f docker-compose.build.yml up --build -d --wait
```

Оба варианта применяют миграции при старте и открывают приложение по адресу [http://localhost:8080](http://localhost:8080). На новой базе выберите «Первый запуск сети?», введите ФИО, телефон, почту и пароль управляющего. После входа откройте «Команда», чтобы добавить кофейню и сотрудников.

### Проверка и остановка

```sh
docker compose ps
curl -fsS http://localhost:8080/health/ready
```

Ответ `Healthy` подтверждает, что nginx передал запрос в API и API подключился к PostgreSQL. Команда `docker compose down` останавливает все три сервиса и сохраняет данные. При следующем запуске войдите под созданной учётной записью.

Для прогона на отдельной базе выполните `scripts/smoke-compose.sh --build` (локальная сборка) или `IMAGE_TAG="$(git rev-parse HEAD)" scripts/smoke-compose.sh` (GHCR). Скрипту нужны Bash, curl, jq и OpenSSL. Он занимает свободный порт, создаёт управляющего, пересоздаёт контейнеры, проверяет повторный вход и удаляет свой тестовый том. Если вы вручную подняли тестовый стек с `docker compose -p coffee-test …`, удаление **его контейнеров и данных** выполняется командой `docker compose -p coffee-test down --volumes`.

### Параметры запуска

| Переменная в `.env` | Назначение |
| --- | --- |
| `WEB_PORT` | Порт веб-клиента и API, по умолчанию `8080`. |
| `WEB_BIND_ADDRESS` | Интерфейс для nginx. По умолчанию `127.0.0.1`. Для доступа из локальной сети укажите LAN-адрес компьютера. |
| `API_UPSTREAM` | Внутренний адрес API для nginx, по умолчанию `http://backend:8080`. Указывайте адрес без пути. |
| `POSTGRES_CONNECTION_STRING` | Полная строка подключения API к другой базе. По умолчанию используется сервис `postgres` и пароль из `POSTGRES_PASSWORD`. |
| `JWT_SIGNING_KEY` | Секрет подписи сессий API. Хранится на сервере и передаётся при запуске. |

Браузер отправляет запросы на `/api` по адресу веб-клиента. Для сборки Capacitor укажите доступный с телефона HTTPS-адрес nginx в `VITE_NATIVE_API_ORIGIN`. Локальный вариант с ADB, а также запуск Android и iOS описаны в [инструкции мобильного клиента](frontend/README.md).

## Структура репозитория

- [backend/](backend/) — API на .NET, доменная модель, миграции и тесты.
- [frontend/](frontend/) — приложение для сотрудника и управляющего на React и Mantine. Клиент организован по Feature-Sliced Design. Мобильные версии используют Capacitor.

## Статус проекта

Реализован базовый функционал первой версии (`v1`): доменная модель сети кофеен, EF Core с миграциями PostgreSQL, JWT-аутентификация и разграничение ролей, составление и публикация расписания с проверкой пересечений, подача пожеланий и просмотр графика сотрудника с коллегами по смене. Функции версий `v2` и `v3` находятся в бэклоге.

## Реализация и архитектурный план

### Текущее состояние (v1)
- Архитектура решения на .NET 10 LTS (`Domain`, `Application`, `Infrastructure`, `Api`, `Tests`).
- Доменные сущности кофеен, сотрудников, ролей (`Manager`, `ShiftLead`, `Barista`, `Trainee`), смен и пожеланий.
- EF Core с миграциями под PostgreSQL 17. Ограничение на пересечение смен использует расширение `btree_gist`, которое устанавливает миграция `PreventOverlappingEmployeeShifts`.
- Глобальный обработчик исключений (`RFC 7807 ProblemDetails`) и автоматическая валидация запросов через `FluentValidation`.
- JWT-аутентификация (`POST /api/v1/auth/bootstrap`, `POST /api/v1/auth/login`) и ролевой доступ.
- Управление сменами (`/api/v1/shifts`, `/api/v1/shops/{shopId}/shifts`, `/api/v1/shops/{shopId}/schedule/publish`) с проверкой пересечений по всей сети.
- Подбор кандидатов (`/api/v1/shops/{shopId}/assignment-candidates`) по кофейне, должности и интервалу смены. Управляющий и менеджер смены видят пересекающиеся назначения и пожелания сотрудников.
- Подача пожеланий по сменам (`/api/v1/preferences/my`, `/api/v1/shops/{shopId}/preferences`) и предупреждения о недоступности.
- Сотрудник видит свои смены и график любой закреплённой кофейни. На телефоне доступны дни недели, на компьютере — недельная сетка.
- В личном профиле можно поменять ФИО, пароль и фотографию. При назначении смены управляющий видит рядом с именем сотрудника его фото или инициалы.
- Проверки состояния `/health` (liveness) и `/health/ready` (readiness с проверкой БД).
- Доменные unit-тесты и интеграционные HTTP-тесты на xUnit и `WebApplicationFactory`.

### В планах (v2 и v3)
- Заявки на обмен сменами между сотрудниками (`#10`).
- Аудит истории изменений расписания (`#11`).
- Фиксация фактического времени (check-in / check-out) и опозданий (`#12`).
- Уведомления об изменениях в графике (`#13`).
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

Во втором терминале запустите клиент и откройте адрес Vite. В этом режиме Vite проксирует запросы к API на `http://localhost:5118`.

```sh
cd frontend
npm ci
npm run dev
```

## Как участвовать

Порядок выбора задач, ветвления и прохождения код-ревью описан в [CONTRIBUTING.md](CONTRIBUTING.md).
