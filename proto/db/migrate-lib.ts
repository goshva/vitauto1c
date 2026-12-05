import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';

/** Инвентарь миграций: файлы на диске, записи журнала Drizzle, строки журнала в БД. */
export interface MigrationInventory {
  dir: string;
  files: string[]; // отсортованные имена файлов .sql
  fileTags: string[]; // теги (имена без .sql)
  fileHashes: Map<string, string>; // tag -> sha256 содержимого (как считает Drizzle)
  journalEntries: { idx: number; tag: string; when: number }[];
  problems: string[];
}

export function readInventory(dir: string): MigrationInventory {
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const fileTags = files.map((f) => f.replace(/\.sql$/, ''));
  const fileHashes = new Map<string, string>();
  for (const f of files) {
    const content = readFileSync(resolve(dir, f), 'utf8');
    fileHashes.set(f.replace(/\.sql$/, ''), createHash('sha256').update(content, 'utf8').digest('hex'));
  }
  const journalPath = resolve(dir, 'meta', '_journal.json');
  let journalEntries: { idx: number; tag: string; when: number }[] = [];
  const problems: string[] = [];
  try {
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries?: unknown[] };
    if (!Array.isArray(journal.entries)) {
      problems.push('meta/_journal.json без entries — штатный мигратор Drizzle не применит ни одной миграции');
    } else {
      journalEntries = journal.entries.map((e) => {
        if (typeof e !== 'object' || e === null) return { idx: -1, tag: '', when: 0 };
        const o = e as Record<string, unknown>;
        return {
          idx: typeof o.idx === 'number' ? o.idx : -1,
          tag: typeof o.tag === 'string' ? o.tag : '',
          when: typeof o.when === 'number' ? o.when : 0,
        };
      });
    }
  } catch (e) {
    problems.push(`meta/_journal.json не читается как JSON: ${(e as Error).message}`);
  }

  // 1. каждый файл зарегистрирован в журнале, каждая запись журнала имеет файл
  const journalTags = new Set(journalEntries.map((e) => e.tag));
  for (const tag of fileTags) {
    if (!journalTags.has(tag)) problems.push(`файл есть, записи журнала нет: ${tag}.sql — штатный мигратор этот файл НИКОГДА не применит`);
  }
  for (const e of journalEntries) {
    if (!fileTags.includes(e.tag)) problems.push(`запись журнала есть, файла нет: ${e.tag}.sql`);
  }

  // 2. тег == числовой префикс файла, idx == числовому префиксу
  for (const f of files) {
    const m = /^(\d{4})_/.exec(f);
    if (!m) { problems.push(`не-числовой префикс у файла ${f}`); continue; }
    const entry = journalEntries.find((e) => e.tag + '.sql' === f);
    if (!entry) continue; // уже отмечено выше
    const fileNum = Number(m[1]);
    if (entry.idx !== fileNum) problems.push(`idx журнала ${entry.idx} не совпадает с префиксом файла ${f}`);
    const expectedTag = f.replace(/\.sql$/, '');
    if (entry.tag !== expectedTag) problems.push(`тег журнала «${entry.tag}» не совпадает с файлом ${f}`);
  }

  // 3. порядок: числовые префиксы файлов строго возрастают, без дублей
  const nums: number[] = files.map((f) => Number(/^(\d{4})_/.exec(f)?.[1] ?? -1));
  if (nums.some((n) => n < 0)) problems.push('есть файлы с не-числовым префиксом');
  for (let i = 1; i < nums.length; i++) {
    const prev = nums[i - 1];
    const curr = nums[i];
    if (prev === undefined || curr === undefined) { problems.push(`внутренняя ошибка индексации при проверке порядка ${files[i]}`); continue; }
    if (curr <= prev) problems.push(`порядок файлов нарушен: ${files[i - 1]} (${prev}) -> ${files[i]} (${curr})`);
  }
  const dups = nums.filter((n: number, i: number) => nums.indexOf(n) !== i);
  if (dups.length) problems.push(`дубли номеров миграций: ${dups.join(', ')}`);

  // 4. журнал: idx без пропусков в смысле «набор idx == набор префиксов файлов» и strictly increasing
  const journalIdxs = journalEntries.map((e) => e.idx).sort((a, b) => a - b);
  const fileNums = nums.slice().sort((a, b) => a - b);
  if (JSON.stringify(journalIdxs) !== JSON.stringify(fileNums)) {
    problems.push(`набор idx журнала [${journalIdxs.join(',')}] не совпадает с набором префиксов файлов [${fileNums.join(',')}]`);
  }

  return { dir, files, fileTags, fileHashes, journalEntries, problems };
}

export interface JournalRow { id: number; hash: string; created_at: string }

export async function queryJournal(pool: Pool): Promise<{ rows: JournalRow[]; error?: string }> {
  try {
    const r = await pool.query<JournalRow>(
      'select id, hash, created_at from drizzle.__drizzle_migrations order by created_at, id',
    );
    return { rows: r.rows };
  } catch (e) {
    return { rows: [], error: (e as Error).message };
  }
}

/** Сверка журнала в БД с файлами: количество, хэши, порядок, пропуски, дубли, лишние. */
export function verifyJournalAgainstFiles(
  inv: MigrationInventory,
  dbRows: JournalRow[],
): { applied: string[]; problems: string[] } {
  const problems: string[] = [];
  const applied: string[] = [];

  if (dbRows.length === 0 && inv.files.length > 0) {
    problems.push('в БД нет ни одной строки журнала drizzle.__drizzle_migrations — миграции не применялись штатным механизмом');
  }
  if (dbRows.length !== inv.files.length) {
    problems.push(`количество строк журнала в БД (${dbRows.length}) != количество файлов миграций (${inv.files.length})`);
  }

  // дубликаты хэшей в БД
  const seen = new Set<string>();
  for (const row of dbRows) {
    if (seen.has(row.hash)) problems.push(`дубликат хэша в журнале БД: id=${row.id} hash=${row.hash.slice(0, 12)}…`);
    seen.add(row.hash);
  }

  // каждый файл должен иметь ровно одну строку журнала с совпадающим хэшем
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
    }
  }
  // лишние строки журнала, которым не соответствует ни один файл
  const fileHashSet = new Set(inv.fileTags.map((t) => inv.fileHashes.get(t)));
  for (const row of dbRows) {
    if (!fileHashSet.has(row.hash)) problems.push(`лишняя строка журнала БД без файла: id=${row.id} hash=${row.hash.slice(0, 12)}… (возможна ручная вставка)`);
  }

  // порядок: created_at строк журнала должен монотонно следовать порядку файлов
  const orderedTags = inv.files.map((f) => f.replace(/\.sql$/, ''));
  const orderedHashes = orderedTags.map((t) => inv.fileHashes.get(t) ?? '');
  const dbHashes = dbRows.map((r) => r.hash);
  if (JSON.stringify(dbHashes) !== JSON.stringify(orderedHashes)) {
    problems.push('порядок строк журнала в БД не соответствует порядку файлов миграций (по created_at)');
  }

  return { applied, problems };
}

/** Проверка фактической схемы вынесена в db/verify-schema.ts (лимит экспортов). */
