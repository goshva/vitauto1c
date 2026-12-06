// Вспомогательный CLI для сценария 52 (изоляция двух параллельных запусков): отдельный процесс
// получает СОБСТВЕННЫЙ RUN_ID (tests/helpers/scratch.ts создаёт уникальный маркер на процесс),
// создаёт свою scratch-БД, печатает `CLAIMED <имя>` в stdout и удаляет ЕЁ в finally.
// Запуск: bun run tests/helpers/scratch-claim.ts  (из proto; вывод: строка CLAIMED …).
import { claimScratchDb, registeredDrop, createdByThisRun } from './scratch.ts';

(async () => {
  try {
    const name = await claimScratchDb();
    console.log('CLAIMED ' + name);
    // stdout должен быть сброшен до выхода; console.log буферизуется, процесс выходит сразу после finally.
    try { for (const n of [...createdByThisRun]) await registeredDrop(n); } catch { /* best-effort: артефакт §3.7 */ }
  } catch (e) {
    console.error('scratch-claim failed: ' + (e as Error).message);
    process.exit(1);
  }
})();
