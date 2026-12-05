import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Инвентарь миграций: файлы на диске и записи журнала Drizzle (исходный порядок). */
export interface MigrationInventory {
  dir: string;
  files: string[]; // имена файлов .sql в порядке каталога (readdirSync + sort — порядок ФС)
  fileTags: string[]; // теги (имена без .sql) в том же порядке
  fileHashes: Map<string, string>; // tag -> sha256 содержимого (ТОЧНО как считает Drizzle, см. sha256Migration)
  journalEntries: { idx: number; tag: string; when: number }[]; // в исходном порядке журнала (НЕ сортировано)
  problems: string[];
}

/**
 * SHA-256 миграции — байт-в-байт алгоритм читалки журнала Drizzle
 * (`drizzle-orm/migrator.js`: `createHash('sha256').update(query, 'utf8').digest('hex')`,
 * query = весь текст файла, НЕ разделённый по statement-breakpoint).
 * Паритет проверен сверкой с фактическим журналом БД (37 строк, хэши совпадают, раунд 25.1).
 */
export function sha256Migration(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function readJournal(dir: string): { entries: { idx: number; tag: string; when: number }[]; readError?: string } {
  const journalPath = resolve(dir, 'meta', '_journal.json');
  try {
    const raw = readFileSync(journalPath, 'utf8');
    const journal = JSON.parse(raw) as { entries?: unknown };
    if (!Array.isArray(journal.entries)) {
      return { entries: [], readError: 'meta/_journal.json без entries — штатный мигратор Drizzle не применит ни одной миграции' };
    }
    const entries = journal.entries.map((e): { idx: number; tag: string; when: number } => {
      if (typeof e !== 'object' || e === null) return { idx: -1, tag: '', when: 0 };
      const o = e as Record<string, unknown>;
      return {
        idx: typeof o.idx === 'number' ? o.idx : -1,
        tag: typeof o.tag === 'string' ? o.tag : '',
        when: typeof o.when === 'number' ? o.when : 0,
      };
    });
    return { entries };
  } catch (e) {
    return { entries: [], readError: `meta/_journal.json не читается как JSON: ${(e as Error).message}` };
  }
}

/**
 * Проверка `_journal.json` СТРОГО по исходному порядку записей (не сортировать:
 * сортировка скрывает нарушение порядка idx/when — дефект, который эта проверка
 * обязана ловить, §2.3 TASK 10.17-C). Порядок файлов — порядок каталога
 * (детерминированный); журнал обязан совпадать с ним позиционно.
 */
export function readInventory(dir: string): MigrationInventory {
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const fileTags = files.map((f) => f.replace(/\.sql$/, ''));
  const fileHashes = new Map<string, string>();
  for (const f of files) {
    const content = readFileSync(resolve(dir, f), 'utf8');
    fileHashes.set(f.replace(/\.sql$/, ''), sha256Migration(content));
  }
  const { entries: journalEntries, readError } = readJournal(dir);
  const problems: string[] = [];
  if (readError) problems.push(readError);

  // 1. полнота: каждый файл в журнале, каждая запись журнала имеет файл, одинаковая длина
  const journalTagSet = new Set(journalEntries.map((e) => e.tag));
  for (const tag of fileTags) {
    if (!journalTagSet.has(tag)) problems.push(`файл есть, записи журнала нет: ${tag}.sql — штатный мигратор этот файл НИКОГДА не применит`);
  }
  for (const e of journalEntries) {
    if (!fileTags.includes(e.tag)) problems.push(`запись журнала есть, файла нет: ${e.tag}.sql`);
  }
  if (journalEntries.length !== files.length) {
    problems.push(`записей журнала (${journalEntries.length}) != файлов (${files.length}) — пропуск или лишняя запись`);
  }

  // 2. тег уникален; idx уникален; тег == имя файла без .sql; idx == числовому префиксу файла
  const tagSeen = new Set<string>();
  const idxSeen = new Set<number>();
  for (const e of journalEntries) {
    if (tagSeen.has(e.tag)) problems.push(`дублирован tag в журнале: ${e.tag}`);
    tagSeen.add(e.tag);
    if (idxSeen.has(e.idx)) problems.push(`дублирован idx в журнале: ${e.idx}`);
    if (e.idx >= 0) idxSeen.add(e.idx);
    const file = files.find((f) => f.replace(/\.sql$/, '') === e.tag);
    if (file) {
      const expectedTag = file.replace(/\.sql$/, '');
      if (e.tag !== expectedTag) problems.push(`тег журнала «${e.tag}» не совпадает с именем файла ${expectedTag}.sql`);
      const fileNum = Number(/^(\d{4})_/.exec(file)?.[1] ?? -1);
      if (fileNum >= 0 && e.idx !== fileNum) problems.push(`idx журнала ${e.idx} не совпадает с префиксом файла ${file} (${fileNum})`);
    }
  }

  // 3. строгая последовательность idx БЕЗ сортировки: позиция i → idx === i, строго возрастает
  for (let i = 0; i < journalEntries.length; i++) {
    const e = journalEntries[i]!;
    if (e.idx !== i) problems.push(`нарушена последовательность idx журнала: позиция ${i} имеет idx ${e.idx}, ожидалось ${i}`);
    if (i > 0) {
      const prev = journalEntries[i - 1]!;
      if (e.idx <= prev.idx) problems.push(`idx журнала не возрастает: ${prev.idx} -> ${e.idx}`);
    }
  }

  // 4. строгое возрастание when БЕЗ сортировки
  for (let i = 1; i < journalEntries.length; i++) {
    const prev = journalEntries[i - 1]!;
    const curr = journalEntries[i]!;
    if (curr.when <= prev.when) problems.push(`when журнала не возрастает строго: ${prev.when} -> ${curr.when} (${prev.tag} -> ${curr.tag})`);
  }

  // 5. журнал позиционно совпадает с порядком файлов (не сортировать ни то, ни другое до сравнения)
  for (let i = 0; i < files.length && i < journalEntries.length; i++) {
    const fileTag = files[i]!.replace(/\.sql$/, '');
    const journal = journalEntries[i]!;
    if (journal.tag !== fileTag) {
      problems.push(`порядок журнала не совпадает с порядком файлов: позиция ${i} журнал «${journal.tag}» vs файл ${files[i]}`);
    }
    const m = /^(\d{4})_/.exec(files[i]!);
    if (m && Number(m[1]) !== journal.idx) problems.push(`числовой префикс файла ${files[i]} (${m[1]}) != idx журнала (${journal.idx}) на позиции ${i}`);
  }
  const nums = files.map((f) => Number(/^(\d{4})_/.exec(f)?.[1] ?? -1));
  if (nums.some((n) => n < 0)) problems.push('есть файлы с не-числовым префиксом');

  return { dir, files, fileTags, fileHashes, journalEntries, problems };
}
