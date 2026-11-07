# WP Maintenance Reporter

WP Maintenance Reporter - это инструмент для мониторинга и получения информации о доступных обновлениях плагинов WordPress.

## Структура проекта

/home/alex/Desktop/wp-maintenance-reporter:
├── package-lock.json
├── package.json
└── src
    └── index.js
└── wordpress-plugin
    └── wp-maintenance-reporter
        └── wp-maintenance-reporter.php

## Функционал

### Основной функционал

1. **Взаимодействие с WordPress API**: Получение информации об обновлениях плагинов через WordPress API.
2. **Использование переменных окружения**: Параметры подключения к WordPress (`WP_URL`, `WP_USERNAME`, `WP_APP_PASSWORD`) задаются через переменные окружения.
3. **Вывод информации**: Информация об обновлениях плагинов выводится в консоль.

## Требования

1. Node.js
2. Установленные зависимости из `package.json`

## Установка и использование

1. Клонируйте репозиторий:

```bash
git clone https://github.com/user/wp-maintenance-reporter.git
```

2. Перейдите в директорию проекта:

```bash
cd wp-maintenance-reporter
```

3. Установите зависимости:

```bash
npm install
```

4. Настройте переменные окружения в `.env`:

```env
WP_URL=your_wordpress_url
WP_USERNAME=your_wordpress_username
WP_APP_PASSWORD=your_wordpress_app_password
```

5. Запустите приложение:

```bash
npm start
```

## Лицензия

ISC



## Описание
Плагин предоставляет безопасный API endpoint для получения информации об обновлениях плагинов WordPress.

## Установка
1. Скопируйте файл плагина в директорию `/wp-content/plugins/` вашего WordPress сайта.
2. Активируйте плагин через панель администратора WordPress.

## Использование
После активации плагина, вы можете получить информацию об обновлениях плагинов через REST API endpoint:

```
GET /wp-json/wp-maintenance-reporter/v1/updates
```

Доступ к endpoint требует прав администратора или пользователя с правами `update_plugins`.

## Требования к системе
- PHP версии 7.4 и выше.
- WordPress версии 5.0 и выше.

## Автор и лицензия
Автор: WP Maintenance Reporter
Лицензия: GPLv2 или выше
