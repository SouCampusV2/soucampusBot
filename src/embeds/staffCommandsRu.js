/**
 * The staff commands card in Russian (owner, 16.12: quicker for him to read). /setup commands
 * posts it right under the English one (STAFF_COMMANDS in templates.js) — keep the two in step,
 * group by group (tests/takeOver.test.js checks the shape).
 *
 * The ONE file in src/ allowed to hold Cyrillic: the bot talks to clients in English only
 * (docs/RULES.md), this card is for staff. tests/ui.test.js exempts this file by name.
 */

export const STAFF_COMMANDS_RU = [
  ['🧭 Два пути заказа', [
    ['Строишь сам', '1) в тикете: `/take price:€…` (работает, даже если клиент не дозаполнил форму) → 2) клиент платит (`/paylink` даёт ему кнопку Pay) → 3) жмёшь **Confirm Payment** — она прямо в тикете → 4) постройка сдана: **Mark as Complete**, тоже в тикете → 5) бот сам просит клиентов об отзыве (канал отзывов + Trustpilot). Канала квот нет.'],
    ['Квоты билдеров', 'Клиент жмёт Submit order → открывается канал квот → клиент принимает квоту → Confirm Payment и Mark as Complete — в канале квот.'],
  ]],
  ['🧱 Ведение заказа', [
    ['/take price:', 'Взять заказ себе (или отдать билдеру) без квот. Работает и на недозаполненной форме. Ещё опции: deadline, note, builder, payment_link, payment_amount, payer.'],
    ['/paylink link: amount:', 'Кнопка «Pay» со ссылкой на счёт в тикете — например, вторая половина оплаты 50/50.'],
    ['/invite user:', 'Пустить в тикет ещё человека (партнёр клиента). Он считается клиентом заказа: жмёт кнопки клиента и оставляет свой отзыв.'],
    ['Кнопки «For the manager»', 'Confirm Payment и Mark as Complete в тикете, который ты взял. Клиент их видит, но нажать не может.'],
  ]],
  ['🔒 Закрытие и возврат', [
    ['Close ticket (кнопка)', 'Канал только для чтения и удаляется через 48 часов. Клиент получает транскрипт.'],
    ['Keep archived (кнопка)', 'Под сообщением о закрытии: оставить канал навсегда.'],
    ['/archive', 'Закрыть тикет и сразу оставить канал в архиве: он не удалится.'],
    ['/reopen', 'Отменить Close ticket: заказ возвращается на свою стадию, не удаляется, клиент снова пишет.'],
  ]],
  ['⭐ Отзывы', [
    ['После Mark as Complete', 'Каждому клиенту заказа — 2 сообщения (отзыв в канале отзывов + Trustpilot), и 2 дня он может написать ОДНО сообщение в канал отзывов. После него бот право забирает.'],
    ['/askreview', 'В тикете готового заказа: прислать эти 2 сообщения ещё раз и дать всем клиентам ещё 2 дня.'],
    ['/reviewpermission user: allow:', '`true` — ещё одно сообщение в канале отзывов (например, удалил отзыв с ошибкой); после него право забирается. `false` — забрать право сразу.'],
  ]],
  ['📊 Посмотреть', [
    ['/orders [status:]', 'Открытые тикеты сервера, просроченные первыми.'],
    ['/stats [days:]', 'Заказы, конверсия, цены и отзывы за период.'],
    ['/rules', 'Правила сервера — ответ видишь только ты. Может любой.'],
  ]],
  ['🃏 Карточки сервера (админы)', [
    ['/setup panel', 'Панель тикетов: выложить или обновить на месте.'],
    ['/setup info · rules · notifications', 'Карточка Welcome, правила, карточка ролей-пингов.'],
    ['/setup commands', 'Эти карточки (английская, русская, испанская).'],
    ['/setup links', 'Ссылки Terms / Privacy / Trustpilot и баннер панели.'],
  ]],
  ['⚙️ Настройка (админы, редко)', [
    ['/setup view', 'Всё, что сейчас настроено.'],
    ['/setup notify [who:]', 'Кого пинговать, когда клиент отправил заказ или открыл support / заявку. Пусто — выкл.'],
    ['/setup client_roles', 'Роли Client / Notable / VIP после оплаченных заказов.'],
    ['/setup manager_role · freelancer_role', 'Кто менеджер / билдер (до 5 ролей).'],
    ['/setup active_orders · help_category · applications_category · quotes · archived', 'Категории для каналов тикетов.'],
    ['/setup reviews · log_channel', 'Канал отзывов; лог для персонала (строка на каждое событие тикета).'],
    ['/setup site_channel', 'Канал, куда постит сайт (портфолио, премейд, фри, анонсы).'],
    ['/setup staff_channels · showcase_reactions · color', 'Каналы персонала, реакции под постами сайта, цвет.'],
  ]],
];

/** Title and footer of the Russian card. */
export const STAFF_COMMANDS_RU_CARD = {
  head: '# 🛠️ Команды бота для персонала\nНабери `/` в канале и выбери команду. Работают только у менеджеров — остальным бот откажет.',
  foot: '-# Команды заказа запускай в тикете этого заказа (или в его канале квот).',
  groups: STAFF_COMMANDS_RU,
};
