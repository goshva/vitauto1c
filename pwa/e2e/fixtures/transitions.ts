import { domain, type UiTransition, type ServerTransition } from './domain';

// ВАЖНО (C3): в модели ДВА разных набора переходов, и путать их нельзя.
//   • uiTransitions (7)  — кнопки интерфейса; те же 7 захардкожены в
//     pwa/src/views/LinesView.vue:528 (const TRANSITIONS). Проверяются в UI.
//   • transitions (10)   — серверная таблица FSM (domain.Transitions /
//     arm.Transitions). В UI не отображается; проверяется через API.
// Задание предлагало параметризовать UI-тесты по `transitions` — это дало бы
// 10 проверок кнопок, которых нет.

export const uiTransitions: UiTransition[] = domain.uiTransitions;
export const serverTransitions: ServerTransition[] = domain.transitions;

/** Админ входит во ВСЕ 7 UI-переходов (decision D9) — поэтому логин один. */
export const adminTransitions: UiTransition[] = uiTransitions.filter(t => t.roles.includes('admin'));

export const transitionsForView = (view: string): UiTransition[] =>
  uiTransitions.filter(t => t.views.includes(view));

export const transitionsForRole = (role: string): UiTransition[] =>
  uiTransitions.filter(t => t.roles.includes(role));

/** Статусы, из которых переход разрешён указанной роли (из rules). */
export const allowedFrom = (t: UiTransition, role: string): string[] =>
  t.rules.filter(r => r.roles.includes(role)).flatMap(r => r.from);

/**
 * Статусы-источники в порядке предпочтения для теста, который ВЫПОЛНЯЕТ переход.
 *
 * Почему не просто первый `from` из модели:
 *   • `closed` из `shipped` бэкенд ПРОПУСКАЕТ, если не отмечено «Документ подписан
 *     оригинал» (backend/internal/arm/lines.go:748) — строка не изменится, и тест упал бы
 *     не по делу. Поэтому начинаем с `ready_to_ship` и `return`, где такого условия нет.
 *   • модель для `reserve` перечисляет `partially_ordered`, а таблица бэкенда
 *     (backend/internal/arm/matrix.go:451) знает только `new`/`in_work`: для
 *     `partially_ordered` кнопку покажут, но обработается 0 строк. Это расхождение
 *     зафиксировано отдельным тестом в process-actions.spec.ts.
 *
 * Значения пересекаются с `allowedFrom(t, 'admin')`: предпочтение не может разрешить то,
 * что модель запрещает (проверяется в самих тестах).
 */
export const PREFERRED_FROM: Record<string, string[]> = {
  reserve: ['new', 'in_work', 'partially_ordered'],
  assembly: ['reserve', 'ready_to_ship', 'return', 'to_stock', 'acceptance'],
  ready_to_ship: ['assembly'],
  shipped: ['paid', 'in_transit'],
  acceptance: ['shipped'],
  return: ['ordered', 'paid', 'closed', 'shipped', 'to_stock', 'in_transit'],
  closed: ['ready_to_ship', 'return', 'shipped', 'assembly'],
};

/** Кандидаты для перехода, пересечённые с тем, что разрешает модель администратору. */
export const candidatesFor = (to: string): string[] => {
  const t = uiTransitions.find(x => x.to === to);
  if (!t) throw new Error(`переход ${to} отсутствует в uiTransitions модели`);
  const model = allowedFrom(t, 'admin');
  const preferred = PREFERRED_FROM[to] ?? model;
  return preferred.filter(c => model.includes(c));
};
