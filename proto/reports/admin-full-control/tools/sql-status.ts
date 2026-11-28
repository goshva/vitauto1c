// A5 · КЛАССИФИКАЦИЯ ДИАГНОСТИК и ИТОГОВЫЙ СТАТУС ФАЙЛА. Единственная реализация.

export type PKind = 'UNSUPPORTED' | 'BLOCKING' | 'WARNING';

// Классы задаются ТОЧНЫМИ префиксами сообщений (а не широкими регулярными выражениями):
// каждое сообщение лексера и парсера перечислено явно. Неизвестное → UNKNOWN → NOT_VERIFIABLE.
const PROBLEM_CLASSES: [string, PKind][] = [
  ['после INSERT INTO нет имени таблицы', 'BLOCKING'],
  ['нет списка колонок', 'BLOCKING'],
  ['не закрыт список колонок', 'BLOCKING'],
  ['DEFAULT VALUES', 'UNSUPPORTED'],
  ['незакрытая строка VALUES', 'BLOCKING'],
  ['колонок ', 'BLOCKING'],
  ['VALUES без строк', 'BLOCKING'],
  ['INSERT … SELECT', 'UNSUPPORTED'],
  ['не найдено VALUES', 'UNSUPPORTED'],
  ['INSERT без INTO', 'UNSUPPORTED'],
  ['INSERT найден текстом, но не разобран', 'UNSUPPORTED'],
  ['незакрытый строковый литерал', 'BLOCKING'],
  ['незакрытый блочный комментарий', 'BLOCKING'],
  ['незакрытая dollar-quoted', 'BLOCKING'],
  ['незакрытый quoted-идентификатор', 'BLOCKING'],
  ['предупреждение: значение', 'WARNING'],
];

/** Класс диагностики по её точному префиксу. */
export function kindOf(problem: string): PKind | 'UNKNOWN' {
  for (const [prefix, kind] of PROBLEM_CLASSES) if (problem.includes(prefix)) return kind;
  return 'UNKNOWN';
}

/**
 * Итоговый статус файла. Нулевое число проблем отдельных INSERT — НЕ критерий PASS:
 * учитываются ошибки лексера и полнота разбора (`insertsInText > inserts`).
 */
export function fileStatus(
  lexProblems: string[], stmtProblems: string[], inserts: number, insertsInText: number,
): 'PASS' | 'PASS_WITH_WARNINGS' | 'NOT_VERIFIABLE' {
  if (lexProblems.length) return 'NOT_VERIFIABLE';
  if (insertsInText > inserts) return 'NOT_VERIFIABLE';
  const kinds = stmtProblems.map(kindOf);
  if (kinds.some((k) => k === 'UNKNOWN' || k === 'BLOCKING' || k === 'UNSUPPORTED')) return 'NOT_VERIFIABLE';
  if (kinds.some((k) => k === 'WARNING')) return 'PASS_WITH_WARNINGS';
  return 'PASS';
}

/** Самотесты классификации (искусственные данные). */
export function fileStatusSelfTest(): { passed: number; failed: string[] } {
  const cases: [string, string[], string[], number, number, ReturnType<typeof fileStatus>][] = [
    ['чистый файл с INSERT', [], [], 1, 1, 'PASS'],
    ['нет списка колонок', [], ['нет списка колонок — сопоставление значений колонкам невозможно'], 1, 1, 'NOT_VERIFIABLE'],
    ['несовпадение колонок и значений', [], ['колонок 2, значений 1 (строка 3)'], 1, 1, 'NOT_VERIFIABLE'],
    ['DEFAULT VALUES', [], ['DEFAULT VALUES — разбор не поддерживается'], 1, 1, 'NOT_VERIFIABLE'],
    ['INSERT … SELECT', [], ['INSERT … SELECT: значения формируются запросом, позиционный разбор не выполняется'], 1, 1, 'NOT_VERIFIABLE'],
    ['незакрытая строка', ['строка 2: незакрытый строковый литерал'], [], 1, 1, 'NOT_VERIFIABLE'],
    ['незакрытый комментарий', ['строка 5: незакрытый блочный комментарий'], [], 1, 1, 'NOT_VERIFIABLE'],
    ['неподдерживаемая форма', [], ['не найдено VALUES — форма не поддерживается'], 1, 1, 'NOT_VERIFIABLE'],
    ['некритичное предупреждение', [], ['предупреждение: значение «now()» — выражение, а не литерал (позиция не проверяема)'], 1, 1, 'PASS_WITH_WARNINGS'],
    ['пустой файл без INSERT', [], [], 0, 0, 'PASS'],
    ['INSERT не удалось разобрать', [], ['INSERT найден текстом, но не разобран лексером — форма не поддерживается'], 0, 1, 'NOT_VERIFIABLE'],
    ['неизвестная ошибка', [], ['что-то новое и непонятное'], 1, 1, 'NOT_VERIFIABLE'],
  ];
  const failed: string[] = [];
  for (const [name, lex, stmt, ins, inText, want] of cases) {
    const got = fileStatus(lex, stmt, ins, inText);
    if (got !== want) failed.push(`${name}: получено ${got}, ожидалось ${want}`);
  }
  return { passed: cases.length - failed.length, failed };
}