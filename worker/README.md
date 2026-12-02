# Подключение формы к Telegram

Сайт остаётся на GitHub Pages, а этот Cloudflare Worker безопасно пересылает сообщения боту. Токен хранится только в настройках Cloudflare и не попадает в файлы сайта.

## 1. Создать бота и получить chat ID

1. Создайте бота через [@BotFather](https://t.me/BotFather) и скопируйте его токен.
2. Откройте диалог с ботом и нажмите **Start**.
3. Узнайте свой Telegram chat ID способом, которому доверяете. Не отправляйте токен бота в чаты или на сторонние сайты.

## 2. Опубликовать Worker

1. В Cloudflare откройте **Workers & Pages**, создайте Worker и замените пример кода содержимым файла `worker/index.js`.
2. В настройках Worker добавьте переменные:
   - `TELEGRAM_BOT_TOKEN` — токен бота; сохраните как **Secret**.
   - `TELEGRAM_CHAT_ID` — ID личного чата или группы, куда присылать сообщения.
   - `ALLOWED_ORIGIN` — `https://byzichka.github.io` (без завершающего `/`).
3. Сохраните изменения. Адрес опубликованного Worker: `https://young-poetry-aec1.byzichka21.workers.dev`.

Для доставки в группу добавьте бота в группу и укажите её chat ID вместо личного.

## 3. Включить форму

В `index.html` у формы `.feedback-form` уже указан URL этого Worker:

```html
<form class="feedback-form" data-endpoint="https://young-poetry-aec1.byzichka21.workers.dev" novalidate>
```

После публикации сайта отправьте тестовое сообщение. Токен бота не добавляйте в `index.html`, `script.js` или другие файлы сайта.
