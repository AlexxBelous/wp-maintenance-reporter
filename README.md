# WP Maintenance Reporter

Инструмент для автоматического сбора информации об обновлениях плагинов WordPress и записи в Google Sheets.

## Как это работает

1. **Выбираете таблицу** клиента в GitHub Actions (dropdown меню)
2. **Приложение читает URL сайтов** из строки 3 выбранной таблицы
3. **Опрашивает каждый сайт** через WordPress REST API
4. **Записывает результаты** обратно в таблицу (строки 5-31)

## Быстрый старт

### 1. Настройка GitHub Secrets

В репозитории: **Settings → Secrets and variables → Actions**

| Secret | Описание | Пример |
|--------|----------|--------|
| `WP_DEFAULT_USERNAME` | Общий username для WordPress | `support@website-ticket.com` |
| `WP_CREDENTIALS` | JSON с паролями для каждого сайта | `{"https://site1.com":"pass1","https://site2.com":"pass2"}` |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | JSON-ключ сервисного аккаунта Google | `{"type":"service_account",...}` |

### 2. Добавление новой таблицы

Отредактируйте `.github/workflows/check-updates.yml`:

```yaml
options:
  - 'Client Name - SPREADSHEET_ID'
  - 'New Client - 1xxxxxxxxxxxxxxxxxx'  # ← добавьте сюда
```

### 3. Запуск

1. Перейдите в **Actions → Check WordPress Plugin Updates**
2. Нажмите **Run workflow**
3. Выберите таблицу из списка
4. Нажмите зелёную кнопку **Run workflow**

## Структура Google Таблицы

| Строка | Содержимое |
|--------|------------|
| 1 | Заголовок (опционально) |
| 2 | Название сайта |
| 3 | **URL сайта** ← читается приложением |
| 4 | Чекбокс |
| 5-31 | Плагины (записываются приложением) |

**Именование листов:** Используется самый свежий лист с датой (например, `Nov 08, 2026`)

## Локальная разработка

```bash
# Установка
npm install

# Копируем конфиг
cp .env.example .env

# Заполняем .env реальными данными
# Запуск
npm start
```

## WordPress плагин

Для работы на каждом WordPress сайте должен быть установлен плагин из `wordpress-plugin/wp-maintenance-reporter/`.

API endpoint: `GET /wp-json/wp-maintenance-reporter/v1/updates`

## Лицензия

ISC
