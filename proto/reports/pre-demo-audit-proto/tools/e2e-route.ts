/**
 * АУДИТ перед демонстрацией · Этапы 5–7: маршрут, инварианты, права.
 * Версия 2: последовательность соответствует фактическому графу переходов
 * (`src/domain/transition.ts`), проверки прав — прямыми вызовами под чужими ролями.
 *
 * Запуск: из `proto/` → `bun run reports/pre-demo-audit-proto/tools/e2e-route.ts`
 */
import { app } from '../../../src/server.ts';
import { pool } from '../../../src/db.ts';
import { encodeSession } from '../../../src/session.ts';
import { resetTo, seedProcess, seedRefs } from '../../../db/seed.ts';

const USERS: Record<string, string> = {
  admin: '11111111-aaaa-1111-1111-111111111101',
  manager: '11111111-aaaa-1111-1111-111111111102',
  storekeeper: '11111111-aaaa-1111-1111-111111111103',
  mechanic: '11111111-aaaa-1111-1111-111111111104',
  municipality: '11111111-aaaa-1111-1111-111111111105',
};

type Res = { status: number; body: Record<string, unknown> };

const call = async (
  method: string, path: string,
  init: { role?: string; body?: unknown; form?: Record<string, string> } = {},
): Promise<Res> => {
  const headers: Record<string, string> = {
    accept: 'application/json', cookie: `arm_session=${encodeSession({
      userId: USERS[init.role ?? 'admin']!, role: init.role ?? 'admin' })}`,
  };
  let payload: string | undefined;
  if (init.body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(init.body); }
  else if (init.form) { headers['content-type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(init.form).toString(); }
  const r = await app.request(path, { method, headers, ...(payload ? { body: payload } : {}) });
  const text = await r.text();
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(text) as Record<string, unknown>; } catch { body = { raw: text.slice(0, 120) }; }
  return { status: r.status, body };
};

const q = async (sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> =>
  (await pool.query(sql, params)).rows as Record<string, unknown>[];

const mark = (id: string, role = 'admin') => call('POST', `/lines/${id}/mark`, { role, body: { marked: true } });
const results: { name: string; ok: boolean; detail: string; defect?: string }[] = [];
const step = (name: string, ok: boolean, detail: string, defect?: string): void => {
  results.push({ name, ok, detail, defect });
  console.log(`${ok ? '  OK  ' : ' FAIL '} ${name.padEnd(48)} ${detail}`);
};

await seedRefs();
await resetTo('happy');
await seedProcess('stock');

const NOM = '77777777-7777-7777-7777-777777777701';
const CUSTOMER = '66666666-6666-6666-6666-666666666601';
const CAR = 'cccccccc-cccc-cccc-cccc-cccccccccc01';
const SERVICE = '22222222-2222-2222-2222-222222222201';

const imported = await call('POST', '/imports', {
  body: { customerId: CUSTOMER, rows: [
    { name: 'Масло моторное 5W-30', article: 'MOT5W30-5L', qty: '2', clientNumber: 'АУД-1', vehiclePlate: 'А123ВС77' },
  ] },
});
const line = (imported.body.lineIds as string[])[0]!;
step('1. Заявка из листа клиента', imported.status === 201, `HTTP ${imported.status}, ${imported.body.number}`);

await call('PATCH', `/lines/${line}`, { body: { field: 'nomenclature_id', value: NOM } });
await call('PATCH', `/lines/${line}`, { body: { field: 'quantity', value: '2' } });
const priced = await call('PATCH', `/lines/${line}`, { body: { field: 'sale_price', value: '1800' } });
const row = await q(`select quantity::text q, sale_price::text p, coefficient::text k from line where id = $1`, [line]);
step('2. Позиция сопоставлена, цена и количество заданы', priced.status === 200,
  `количество ${row[0]!.q}, цена ${row[0]!.p}, коэффициент ${row[0]!.k}`);

const bal0 = await call('GET', `/stock/balance?nomenclatureId=${NOM}`);
const onHand0 = ((bal0.body.items as { on_hand: string }[]) ?? []).reduce((a, b) => a + Number(b.on_hand), 0);
step('3. Доступный остаток прочитан', bal0.status === 200, `остаток = ${onHand0}`);

// --- ИНВАРИАНТ 1: резерв сверх доступного ---------------------------------------------
await call('PATCH', `/lines/${line}`, { body: { field: 'quantity', value: '99' } });
await mark(line);
const overReserve = await call('POST', '/lines/transition', { body: { to: 'reserve' } });
const afterReserve = await q(`select status from line where id = $1`, [line]);
const reserved = await q(`select coalesce(sum(reserved),0)::text r from stock_balance where nomenclature_id = $1`, [NOM]);
step('И1. Резерв 99 шт при остатке ' + onHand0, overReserve.status !== 200,
  `HTTP ${overReserve.status}, статус строки «${afterReserve[0]!.status}», в остатке зарезервировано ${reserved[0]!.r}`,
  overReserve.status === 200 ? 'резерв не сверяется с доступным количеством и не уменьшает остаток' : undefined);
await call('PATCH', `/lines/${line}`, { body: { field: 'quantity', value: '2' } });

// --- ФТ 11: «Резервировать доступное» и строка «к дозаказу» ----------------------------
const before = Number((await q(`select count(*)::int n from line`))[0]!.n);
const avail = await call('POST', '/supply/available', { body: {} });
const after = Number((await q(`select count(*)::int n from line`))[0]!.n);
step('ФТ11. «Резервировать доступное» + дозаказ', avail.status !== 404,
  `эндпоинт /supply/available → HTTP ${avail.status}; строк ${before} → ${after}`,
  avail.status === 404 ? 'кнопки и авто-строки дозаказа в proto нет (в legacy была)' : undefined);

// --- ФТ 11 (инвариант): дефицит оформляется закупкой вручную ---------------------------
const so = await (async () => {
  const suppliers = await call('GET', '/suppliers');
  const supplierId = (suppliers.body.items as { id: string }[])[0]!.id;
  await mark(line);
  return call('POST', '/supplier-orders', { body: { supplierId } });
})();
step('6. Заказ поставщику по отмеченным строкам', so.status === 201, `HTTP ${so.status}, ${so.body.number}`);
const soId = String(so.body.id);
step('6a. Подтверждение заказа', (await call('POST', `/supplier-orders/${soId}/confirm`, { body: {} })).status === 200,
  `HTTP 200`);

// --- M7/P2: оплата и путь --------------------------------------------------------------
await mark(line); await call('POST', '/supply/status', { body: { status: 'paid' } });
await mark(line); await call('POST', '/supply/status', { body: { status: 'in_transit' } });
const transit = await q(`select status from line where id = $1`, [line]);
step('7. Оплата и «в пути» (M7, P2)', transit[0]!.status === 'in_transit', `статус «${transit[0]!.status}»`);

// --- K1: приёмка ------------------------------------------------------------------------
await mark(line); await call('POST', '/supply/status', { body: { status: 'acceptance' } });
const receipt = await call('POST', '/receipts', { body: {} });
const receiptId = String(receipt.body.id);
const posted = await call('POST', `/receipts/${receiptId}/post`, { body: {} });
const bal1 = await call('GET', `/stock/balance?nomenclatureId=${NOM}`);
const onHand1 = ((bal1.body.items as { on_hand: string }[]) ?? []).reduce((a, b) => a + Number(b.on_hand), 0);
step('8. Приёмка проведена, товар на складе', posted.status === 200 && onHand1 > onHand0,
  `приёмка ${receipt.body.number}: HTTP ${posted.status}, движений ${posted.body.moved}, остаток ${onHand0} → ${onHand1}`);

// --- ИНВАРИАНТ 3: повторное проведение -------------------------------------------------
const moves0 = Number((await q(`select count(*)::int n from stock_move where line_id = $1`, [line]))[0]!.n);
const repost = await call('POST', `/receipts/${receiptId}/post`, { body: {} });
const moves1 = Number((await q(`select count(*)::int n from stock_move where line_id = $1`, [line]))[0]!.n);
step('И3. Повторное проведение не дублирует', repost.status === 409 && moves0 === moves1,
  `HTTP ${repost.status}, движений ${moves0} → ${moves1}`);

// --- K2: размещение ---------------------------------------------------------------------
const cells = await call('GET', '/refs/cells');
const cellId = (cells.body.items as { id: string }[])[0]!.id;
const placed = await call('POST', `/lines/${line}/cell`, { body: { cellId } });
step('9. Размещение в ячейке (K2)', placed.status === 200, `HTTP ${placed.status}`);

// --- M9/K3: комплектация ---------------------------------------------------------------
await mark(line);
const asm = await call('POST', '/lines/transition', { body: { to: 'assembly' } });
await mark(line);
const ready = await call('POST', '/lines/transition', { body: { to: 'ready_to_ship' } });
step('10. Комплектация → собрано (M9, K3)', asm.status === 200 && ready.status === 200,
  `HTTP ${asm.status} → ${ready.status}`);

// --- K5: отгрузка -----------------------------------------------------------------------
await mark(line);
const shipment = await call('POST', '/shipments', { body: {} });
const shipped = await call('POST', `/shipments/${String(shipment.body.id)}/ship`, { body: {} });
const afterShip = await q(`select status from line where id = $1`, [line]);
step('11. Отгрузка (K5)', shipped.status === 200 && afterShip[0]!.status === 'shipped',
  `отгрузка ${shipment.body.number}: HTTP ${shipped.status}, статус «${afterShip[0]!.status}»`);

// --- N3/K6: возврат ---------------------------------------------------------------------
const beforeRet = Number((await q(`select coalesce(sum(on_hand),0)::numeric n from stock_balance where nomenclature_id = $1`, [NOM]))[0]!.n);
const ret = await (async () => { await mark(line); return call('POST', '/returns', { body: { kind: 'client' } }); })();
const retId = String(ret.body.id);
const accepted = await call('POST', `/returns/${retId}/accept`, { body: {} });
const afterRet = Number((await q(`select coalesce(sum(on_hand),0)::numeric n from stock_balance where nomenclature_id = $1`, [NOM]))[0]!.n);
const retLinked = await q(`select counterparty_id is not null c, kind from return_order where id = $1`, [retId]);
step('12. Возврат оформлен, принят, остаток вырос', ret.status === 201 && accepted.status === 200 && afterRet > beforeRet,
  `возврат ${ret.body.number}: HTTP ${accepted.status}, остаток ${beforeRet} → ${afterRet}, связь с контрагентом ${retLinked[0]!.c}`);

// --- ИНВАРИАНТ: возврат больше отгруженного --------------------------------------------
await call('PATCH', `/lines/${line}`, { body: { field: 'quantity', value: '50' } });
await mark(line);
const bigReturn = await call('POST', '/returns', { body: { kind: 'client' } });
if (bigReturn.status === 201) {
  const bigId = String(bigReturn.body.id);
  const bigAccept = await call('POST', `/returns/${bigId}/accept`, { body: {} });
  const retQty = await q(`select quantity::text q from line where return_id = $1`, [bigId]);
  step('И4. Возврат больше отгруженного (50 при 2)', false,
    `HTTP ${bigAccept.status}, в возврате ${retQty[0]?.q ?? '—'} шт`,
    'количество возврата не сверяется с отгруженным');
  await call('POST', `/returns/${bigId}/close`, { body: {} });
} else {
  step('И4. Возврат больше отгруженного', true, `отказ HTTP ${bigReturn.status}`);
}

// --- G1/G9: заказ-наряд -----------------------------------------------------------------
const wo = await call('POST', '/work-orders', { body: { carId: CAR, serviceTypeId: SERVICE } });
const woId = String(wo.body.id);
const labor = await call('POST', `/work-orders/${woId}/labor`, { role: 'mechanic',
  body: { name: 'Замена масла', normHours: '1.5', salePrice: '1500' } });
const part = await call('POST', `/work-orders/${woId}/part`, { body: { nomenclatureId: NOM, quantity: '1' } });
const woClosed = await call('POST', `/work-orders/${woId}/transition`, { role: 'mechanic', body: { to: 'closed' } });
step('13. Заказ-наряд: работы, запчасть, закрытие', labor.status === 201 && part.status === 201 && woClosed.status === 200,
  `${wo.body.number}: работа HTTP ${labor.status}, запчасть HTTP ${part.status}, закрытие HTTP ${woClosed.status}`);

// ═══ ЭТАП 7. ПРАВА: попытки чужими ролями ═══════════════════════════════════════════════
console.log('\n── Права: операции под ролью, которой они не предназначены ──');

const storeView = await call('GET', '/lines?limit=1', { role: 'storekeeper' });
const storeItem = ((storeView.body.items as Record<string, unknown>[]) ?? [])[0] ?? {};
step('П1. Кладовщик не видит себестоимость', !('costPrice' in storeItem),
  `costPrice в ответе: ${'costPrice' in storeItem}`);

const mechView = await call('GET', '/lines?limit=1', { role: 'mechanic' });
const mechItem = ((mechView.body.items as Record<string, unknown>[]) ?? [])[0] ?? {};
step('П2. Механик не видит себестоимость', !('costPrice' in mechItem),
  `costPrice в ответе: ${'costPrice' in mechItem}`);

// Новая строка, чтобы не портить пройденный маршрут.
const fresh = await call('POST', '/imports', {
  body: { customerId: CUSTOMER, rows: [{ name: 'Фильтр салонный', article: 'FLT-CAB-001', qty: '1', clientNumber: 'АУД-2' }] },
});
const freshLine = (fresh.body.lineIds as string[])[0]!;

await mark(freshLine, 'municipality');
const clientMoves = await call('POST', '/lines/transition', { role: 'municipality', body: { to: 'reserve' } });
const freshStatus = await q(`select status from line where id = $1`, [freshLine]);
step('П3. ЗАКАЗЧИК (municipality) двигает строку по процессу', clientMoves.status === 403,
  `HTTP ${clientMoves.status}, статус строки «${freshStatus[0]!.status}»`,
  clientMoves.status !== 403 ? 'право на переходы строк не проверяется: роль заказчика выполнила действие менеджера' : undefined);

await call('POST', `/lines/${freshLine}/mark`, { role: 'mechanic', body: { marked: true } });
const mechReceipt = await call('POST', '/receipts', { role: 'mechanic', body: {} });
step('П4. МЕХАНИК создаёт приёмку', mechReceipt.status === 403,
  `HTTP ${mechReceipt.status}${mechReceipt.body.number ? ', документ ' + String(mechReceipt.body.number) : ''}`,
  mechReceipt.status !== 403 ? 'права на приёмку не проверяются' : undefined);

await call('POST', `/lines/${freshLine}/mark`, { role: 'storekeeper', body: { marked: true } });
const suppliers2 = await call('GET', '/suppliers', { role: 'storekeeper' });
const storeSo = await call('POST', '/supplier-orders', {
  role: 'storekeeper', body: { supplierId: (suppliers2.body.items as { id: string }[])[0]!.id } });
step('П5. КЛАДОВЩИК оформляет закупку', storeSo.status === 403,
  `HTTP ${storeSo.status}${storeSo.body.number ? ', документ ' + String(storeSo.body.number) : ''}`,
  storeSo.status !== 403 ? 'права на закупку не проверяются' : undefined);

const mechShip = await call('POST', '/shipments', { role: 'mechanic', body: {} });
step('П6. МЕХАНИК создаёт отгрузку (строки отмечены)', mechShip.status === 403 || mechShip.status === 409,
  `HTTP ${mechShip.status}`);

const mechAudit = await call('GET', '/audit', { role: 'mechanic' });
step('П7. Механик не читает общий журнал', mechAudit.status === 403, `HTTP ${mechAudit.status}`);

const mechCost = await call('GET', '/reports/profitability', { role: 'mechanic' });
step('П8. Механик не читает отчёт с себестоимостью', mechCost.status === 403, `HTTP ${mechCost.status}`);

const storeCost = await call('GET', '/reports/profitability', { role: 'storekeeper' });
step('П9. Кладовщик не читает отчёт с себестоимостью', storeCost.status === 403, `HTTP ${storeCost.status}`);

const mechHist = await call('GET', `/work-orders/${woId}/history`, { role: 'mechanic' });
step('П10. Механик читает историю наряда без себестоимости',
  mechHist.status === 200 && !JSON.stringify(mechHist.body).includes('costPrice'),
  `HTTP ${mechHist.status}, costPrice в теле: ${JSON.stringify(mechHist.body).includes('costPrice')}`);
const mgrHist = await call('GET', `/work-orders/${woId}/history`, { role: 'manager' });
step('П11. Менеджер историю наряда не читает', mgrHist.status === 403, `HTTP ${mgrHist.status}`);

// Итог: сколько проверок провалено
const failed = results.filter((r) => !r.ok);
const defects = results.filter((r) => r.defect);
console.log(`\n══ ИТОГ ══ проверок ${results.length}, провалено ${failed.length}, из них дефектов ${defects.length}`);
for (const d of defects) console.log(`  ДЕФЕКТ: ${d.name} — ${d.defect}`);

await pool.end();
