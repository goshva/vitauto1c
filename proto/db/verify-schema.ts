import { Pool } from 'pg';

/** Проверка фактической схемы, которую создают миграции. Только чтение.
 *  Возвращает список колонок line и наполняет out проблемами (line.author_id,
 *  FK ON DELETE SET NULL, таблицы миграций). Не заглушка: реальные запросы
 *  к information_schema/pg_indexes. */
export async function verifySchema(pool: Pool, out: string[]): Promise<{ lineColumns: string[] }> {
  const lineCols = await pool.query("select column_name from information_schema.columns where table_schema='public' and table_name='line' order by ordinal_position");
  const lineColumnNames = lineCols.rows.map((r) => r.column_name);
  if (!lineColumnNames.includes('author_id')) out.push('фактическая схема: line.author_id отсутствует — миграция 0036_line_author_id не применена фактически');

  const fk = await pool.query(`select tc.constraint_name, kcu.column_name, ccu.table_name as ref_table, ccu.column_name as ref_column, rc.delete_rule
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
    join information_schema.referential_constraints rc on rc.constraint_name = tc.constraint_name and rc.constraint_schema = tc.table_schema
    join information_schema.constraint_column_usage ccu on rc.unique_constraint_name = ccu.constraint_name and rc.unique_constraint_schema = ccu.constraint_schema
    where tc.table_schema='public' and tc.table_name='line' and tc.constraint_type='FOREIGN KEY' and kcu.column_name='author_id'`);
  const authorFk = fk.rows.find((r) => r.column_name === 'author_id');
  if (!authorFk) out.push('фактическая схема: FK line.author_id -> app_user.id отсутствует');
  else if (authorFk.delete_rule !== 'SET NULL') out.push(`фактическая схема: FK line.author_id имеет delete_rule=${authorFk.delete_rule}, ожидалось SET NULL`);

  const requiredTables = ['line_view', 'shipment', 'stock_move', 'audit_log', 'line', 'app_user', 'nomenclature'];
  const tables = await pool.query("select table_name from information_schema.tables where table_schema='public'");
  const tableSet = new Set(tables.rows.map((r) => r.table_name));
  for (const t of requiredTables) {
    if (!tableSet.has(t)) out.push(`фактическая схема: таблица ${t} отсутствует`);
  }

  const indexes = await pool.query("select indexname from pg_indexes where schemaname='public' and indexname not like 'pg_%' order by indexname");
  console.log(`  индексы/ограничения public (${indexes.rows.length}): ${indexes.rows.map((r) => r.indexname).join(', ')}`);

  return { lineColumns: lineColumnNames };
}
