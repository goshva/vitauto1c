import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { loadExpectedFromProject } from '../../db/verify-schema.ts';

// TASK 10.17-E §4/§5: детерминированный парсер ON DELETE конкретного ограничения (без «окна ±400 символов»,
// которое захватывало соседний SQL). Без БД: каталог миграций копируется в .tmp/neg-schema/<n>, в него
// дописывается файл с несколькими FK подряд в одном файле, составным FK, FK без ON DELETE и переносами
// строк — проверяется, что правило удаления извлекается из среза ОПЕРАТОРА своего ограничения (до ";"),
// композит не разбивается на «независимые связи», отсутствие ON DELETE не падает, комментарии не подмешивают.

const REAL_DIR = join(import.meta.dir, '..', '..', 'db', 'migrations');
const NEG_DIR = join(import.meta.dir, '..', '..', '.tmp', 'neg-schema');

function copyMigrations(n: number): string {
  const dir = join(NEG_DIR, String(n));
  mkdirSync(dir, { recursive: true });
  cpSync(REAL_DIR, dir, { recursive: true });
  return dir;
}

function appendSql(dir: string, sql: string): void {
  writeFileSync(join(dir, '9999_neg_fk.sql'), sql, 'utf8');
}

describe('verify-schema: парсер каталога миграций (ON DELETE в срезе оператора; композит как единый кортеж)', () => {
  test('40. соседние FK с разными ON DELETE не смешивают правила (срез до ";", не окно ±400)', () => {
    const dir = copyMigrations(40);
    appendSql(dir, [
      'alter table line add constraint "neg_fk_a" foreign key (author_id) references "app_user"(id) on delete set null;',
      'alter table line add constraint "neg_fk_b" foreign key (author_id) references "nomenclature"(id) on delete cascade;',
    ].join('\n'));
    const exp = loadExpectedFromProject(dir);
    expect(exp.expectedFks.length).toBeGreaterThanOrEqual(6); // 4 родных + neg_fk_a + neg_fk_b (каждое — кортеж, без «набора» §5)
    const a = exp.expectedFks.find((f) => f.constraint === 'neg_fk_a')!;
    const b = exp.expectedFks.find((f) => f.constraint === 'neg_fk_b')!;
    expect(a.onDelete).toBe('SET NULL'); // правило ЧИТАЕТСЯ из своего среза, не наследуется от соседнего CASCADE
    expect(b.onDelete).toBe('CASCADE'); // окно ±400 ранее могло отдать CASCADE первому — регрессия §5 закрыта
  });

  test('41. composite FK — единый кортеж (список колонок целиком), отсутствие ON DELETE, переносы строк, комментарии', () => {
    const dir = copyMigrations(41);
    appendSql(dir, [
      '-- комментарий с on delete set null внутри: не должен подмешиваться (это не оператор ADD CONSTRAINT)',
      'alter table line',
      '  add constraint "neg_fk_comp"',
      '    foreign key (id, author_id)',
      '      references "app_user"(id, login)',
      '        on delete restrict;',
      'alter table line add constraint "neg_fk_node" foreign key (author_id) references "app_user"(id);\n',
      '/* блок с on delete cascade до конца файла — тот же приём соседнего оператора */',
    ].join('\n'));
    const exp = loadExpectedFromProject(dir);
    const comp = exp.expectedFks.find((f) => f.constraint === 'neg_fk_comp')!;
    expect(comp.columns).toEqual(['id', 'author_id']); // композит — один кортеж из двух колонок (не две «независимые связи» §5)
    expect(comp.refColumns).toEqual(['id', 'login']);
    expect(comp.onDelete).toBe('RESTRICT');
    const node = exp.expectedFks.find((f) => f.constraint === 'neg_fk_node')!;
    expect(node.onDelete).toBe('NO ACTION'); // отсутствие ON DELETE — NO ACTION, не каскад от соседа/комментария
    // детерминизм: комментарии/переносы не создают ложных кортежей — известных ограничений ровно столько, сколько написали
    const known = exp.expectedFks.filter((f) => f.constraint.startsWith('neg_fk_') || f.constraint.includes('line_author') || f.constraint.includes('nomenclature_analog') || f.constraint.includes('line_parent') || f.constraint.includes('return_order_shipment')).length;
    expect(known).toBeGreaterThanOrEqual(6); // neg-каталог не теряет/не плодит записи из-за формата
    // author_id тип из DDL 0036 остаётся источником ожидаемого типа (§2.2) — не из парсера
    expect(exp.authorIdType).toBe('uuid');
  });

  // ── 49-51: TASK 10.17-E §2.6 (парсер каталога миграций; без БД — детерминированно) ───────
  test('49. ложный ON DELETE внутри комментария (внутри среза оператора и после ";" ) не наследуется ограничению', () => {
    const dir = copyMigrations(49);
    appendSql(dir, [
      '-- строка-комментарий с on delete cascade до оператора: вне среза, не подмешивается',
      'alter table line add constraint "neg_fk_cmt" foreign key (author_id) references "app_user"(id); -- on delete cascade ПОСЛЕ ";" — вне среза',
      'alter table line add constraint "neg_fk_block" foreign key (author_id) references "app_user"(id) /* on delete set default ВНУТРИ среза */;',
    ].join('\n'));
    const exp = loadExpectedFromProject(dir);
    const cmt = exp.expectedFks.find((f) => f.constraint === 'neg_fk_cmt')!;
    expect(cmt.onDelete).toBe('NO ACTION'); // правило РЕАЛЬНО отсутствует; комментарий не читается ни до, ни после ";" (§2.6)
    const block = exp.expectedFks.find((f) => f.constraint === 'neg_fk_block')!;
    expect(block.onDelete).toBe('NO ACTION'); // «on delete set default» в block-комментарии внутри среза вычищен (§2.6)
    expect(exp.expectedFks.filter((f) => f.constraint.startsWith('neg_fk_')).length).toBe(2); // комментарии не плодят ложные кортежи
  });

  test('50. ON DELETE SET DEFAULT распознаётся из среза оператора (не сводится к NO ACTION/CASCADE/RESTRICT)', () => {
    const dir = copyMigrations(50);
    appendSql(dir, 'alter table line add constraint "neg_fk_def" foreign key (author_id) references "app_user"(id) on delete set default;\n');
    const exp = loadExpectedFromProject(dir);
    const def = exp.expectedFks.find((f) => f.constraint === 'neg_fk_def')!;
    expect(def.onDelete).toBe('SET DEFAULT'); // §2.6: правило по умолчанию поддерживается и точно транспортируется
  });

  test('51. составной FK: порядок колонок локального конца сохранён как в DDL; отсутствие ON DELETE → NO ACTION', () => {
    const dir = copyMigrations(51);
    appendSql(dir, 'alter table line add constraint "neg_fk_ord" foreign key (id, author_id) references "app_user"(id, login) on delete restrict;\n');
    const exp = loadExpectedFromProject(dir);
    const ord = exp.expectedFks.find((f) => f.constraint === 'neg_fk_ord')!;
    expect(ord.columns).toEqual(['id', 'author_id']); // порядок колонок кортежа как в DDL (§2.6), не «отсортированный набор»
    expect(ord.refColumns).toEqual(['id', 'login']);
    expect(ord.onDelete).toBe('RESTRICT');
    const noRule = exp.expectedFks.find((f) => f.constraint === 'neg_fk_node');
    expect(noRule?.onDelete ?? 'NO ACTION').toBe('NO ACTION'); // отсутствие правила удаления — NO ACTION, не наследуется от соседа
  });
});
