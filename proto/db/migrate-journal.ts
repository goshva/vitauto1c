import { Pool } from 'pg';

import type { MigrationInventory } from './migrate-lib.ts';

export interface JournalRow { id: number; hash: string; created_at: string }

/** Чтение журнала БД. Ошибка классифицируется вызывающим: 42P01 «relation … does not exist» = чистая БД (таблицы нет), остальное = авария. */
export async function queryJournal(pool: Pool): Promise<{ rows: JournalRow[]; error?: string; code?: string }> {
  try {
    const r = await pool.query<JournalRow>(
      'select id, hash, created_at from drizzle.__drizzle_migrations order by created_at, id',
    );
    return { rows: r.rows };
  } catch (e) {
    const err = e as { message?: string; code?: string };
    return { rows: [], error: err.message ?? String(e), code: err.code };
  }
}

/**
 * Сверка журнала в БД с файлами: количество, хэши, порядок, пропуски, дубли, лишние.
 * Хэш строки журнала сравнивается с sha256 файла из `migrate-lib.ts` — тем же алгоритмом,
 * которым Drizzle кладёт строку журнала (паритет алгоритма проверен сверкой 37 строк).
 */
export function verifyJournalAgainstFiles(
  inv: MigrationInventory,
  dbRows: JournalRow[],
): { applied: string[]; alreadyApplied: string[]; problems: string[] } {
  const problems: string[] = [];
  const applied: string[] = [];
  const alreadyApplied: string[] = [];

  if (dbRows.length === 0 && inv.files.length > 0) {
    problems.push('в БД нет ни одной строки журнала drizzle.__drizzle_migrations — миграции не применялись штатным механизмом');
  }
  if (dbRows.length !== inv.files.length) {
    problems.push(`количество строк журнала в БД (${dbRows.length}) != количество файлов миграций (${inv.files.length})`);
  }

  const seen = new Set<string>();
  for (const row of dbRows) {
    if (seen.has(row.hash)) problems.push(`дубликат хэша в журнале БД: id=${row.id} hash=${row.hash.slice(0, 12)}…`);
    seen.add(row.hash);
  }

  const hashToRows = new Map<string, JournalRow[]>();
  for (const row of dbRows) {
    const list = hashToRows.get(row.hash) ?? [];
    list.push(row);
    hashToRows.set(row.hash, list);
  }
  for (const tag of inv.fileTags) {
    const h = inv.fileHashes.get(tag) ?? '';
    const rows = hashToRows.get(h) ?? [];
    if (rows.length === 0) {
      problems.push(`миграция не применена (нет строки журнала с её хэшем): ${tag}.sql`);
    } else {
      applied.push(tag);
      alreadyApplied.push(tag);
    }
  }
  const fileHashSet = new Set(inv.fileTags.map((t) => inv.fileHashes.get(t)));
  for (const row of dbRows) {
    if (!fileHashSet.has(row.hash)) problems.push(`лишняя строка журнала БД без файла: id=${row.id} hash=${row.hash.slice(0, 12)}… (возможна ручная вставка)`);
  }

  const orderedTags = inv.files.map((f) => f.replace(/\.sql$/, ''));
  const orderedHashes = orderedTags.map((t) => inv.fileHashes.get(t) ?? '');
  const dbHashes = dbRows.map((r) => r.hash);
  if (JSON.stringify(dbHashes) !== JSON.stringify(orderedHashes)) {
    problems.push('порядок строк журнала в БД не соответствует порядку файлов миграций (по created_at)');
  }

  return { applied, alreadyApplied, problems };
}

/** JSON-снимок журнала для аудита: исходный порядок записей, без сортировки (сортировка скрывает нарушения §2.3). */
export function journalSnapshot(inv: MigrationInventory): string {
  return JSON.stringify(inv.journalEntries.map((e) => ({ idx: e.idx, tag: e.tag, when: e.when })));
}
