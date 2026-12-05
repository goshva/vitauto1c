import type { MiddlewareHandler } from 'hono';
import { guard } from './auth.ts';
import { problemResponse } from './problem.ts';
import type { Action } from './domain/access.ts';

// ПРАВА НА ОПЕРАЦИИ — ОДНОЙ ТАБЛИЦЕЙ (находки D3–D5 аудита).
//
// Было: право объявлено в `domain/access.ts`, но обработчик его не вызывал. Проверки
// стояли лишь в 35 из 79 маршрутов: переходы строк, приёмка, отгрузка, закупка, счета и
// наряды были открыты любой роли — аудит показал роль заказчика, двигающую строки,
// механика, создающего приёмку, и кладовщика, оформляющего закупку.
//
// ПОЧЕМУ ТАБЛИЦЕЙ, А НЕ В КАЖДОМ ОБРАБОТЧИКЕ. Проверка в обработчике — это десятки
// поводов её забыть, и именно так права и разошлись с кодом. Здесь правило одно на всё
// приложение: путь и метод → действие. Забыть можно только строку в таблице, и она
// видна целиком.
//
// ЧТО НЕ ЗДЕСЬ. Чтение списков и карточек (`GET`) остаётся по праву `request.view`,
// которое есть у всех ролей, а закрытые COLUMNS прячутся отдельно (`domain/columns.ts`).
// Отчёты, журнал, история наряда и назначение процесса уже проверяются в обработчиках —
// дублировать их здесь не нужно.

/** Путь и метод → действие. Порядок важен: первое совпадение выигрывает. */
const RULES: { method: string; path: RegExp; action: Action }[] = [
  // Переходы по процессу: менеджер ведёт заказ, кладовщик — складские состояния.
  { method: 'POST', path: /^\/lines\/transition$/, action: 'line.transition' },
  { method: 'POST', path: /^\/lines\/step$/, action: 'line.transition' },
  { method: 'POST', path: /^\/supply\/available$/, action: 'line.transition' },
  // Складские документы — кладовщик (ФТ v2 п. 5, ТЗ 4.2).
  { method: 'POST', path: /^\/receipts$/, action: 'receipt.create' },
  { method: 'POST', path: /^\/receipts\/[^/]+\/post$/, action: 'receipt.create' },
  { method: 'POST', path: /^\/shipments$/, action: 'shipment.create' },
  { method: 'POST', path: /^\/shipments\/[^/]+\/ship$/, action: 'shipment.create' },
  { method: 'POST', path: /^\/stock\/moves$/, action: 'stock.issue' },
  // Закупка и счета — менеджер (ТЗ 4.1).
  { method: 'POST', path: /^\/supplier-orders$/, action: 'purchase.create' },
  { method: 'POST', path: /^\/supplier-orders\/[^/]+\/(confirm|cancel|receive)$/, action: 'purchase.create' },
  // Удаление заказа — отдельное право (`data.delete`), а не `purchase.create`:
  // DEC-OWNER-15 требует для закрытого заказа только администратора, поэтому роль
  // проверяется в обработчике, а маршрут обязан быть в таблице целиком.
  { method: 'DELETE', path: /^\/supplier-orders\/[^/]+$/, action: 'data.delete' },
  { method: 'POST', path: /^\/invoices$/, action: 'invoice.manage' },
  { method: 'POST', path: /^\/invoices\/[^/]+\/transition$/, action: 'invoice.manage' },
  // Ремонт — открытие наряда доступно менеджеру и механику (G1, БТ п.20: автор
  // записывается при создании; заведение ≠ выполнение ремонта — см. `work.create`).
  // Выполнение работ (labor/part/transition) — механик (ТЗ 4.3).
  { method: 'POST', path: /^\/work-orders$/, action: 'work.create' },
  { method: 'POST', path: /^\/work-orders\/[^/]+\/(labor|part|transition)$/, action: 'work.execute' },
  // Возвраты: оформление, приём, передача поставщику и закрытие — менеджер и
  // кладовщик (ФТ v2 п. 18: «доступны и менеджеру, и кладовщику»).
  { method: 'POST', path: /^\/returns$/, action: 'return.create' },
  { method: 'POST', path: /^\/returns\/[^/]+\/(accept|supplier|close)$/, action: 'return.create' },
  // Создание заявки — заказчик и менеджер (ТЗ 3.1).
  { method: 'POST', path: /^\/imports$/, action: 'request.create' },
];

/** Действие, требуемое для запроса, либо null — если правило не задано. */
const actionFor = (method: string, path: string): Action | null => {
  const m = method.toUpperCase();
  for (const rule of RULES) {
    if (rule.method === m && rule.path.test(path)) return rule.action;
  }
  return null;
};

export const routeRights: MiddlewareHandler = async (c, next) => {
  const action = actionFor(c.req.method, c.req.path);
  if (!action) return next();

  const denial = guard(c, action);
  // 403 с тем же форматом ошибки, что и всё API: право — не «бизнес-логика отказывает»,
  // и оператор должен видеть причину «нет права», а не «недопустимый переход».
  if (denial) return problemResponse(c, denial);

  return next();
};
