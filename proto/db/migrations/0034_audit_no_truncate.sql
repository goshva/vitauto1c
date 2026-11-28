-- TRUNCATE ТОЖЕ ЗАПРЕЩЁН: журнал очищается только в режиме обслуживания.
--
-- Почему отдельная миграция. Триггер `0033_audit_immutable.sql` построчный: он ловит
-- UPDATE и DELETE, но TRUNCATE — операция над таблицей, и построчные триггеры на неё
-- не срабатывают. Проверено: `truncate audit_log` вычищал журнал целиком, то есть
-- неизменяемость обходилась одной командой (находка B9).
--
-- ЧТО РАЗРЕШЕНО. Очистка возможна только при ЯВНО включённом режиме обслуживания:
-- `set_config('app.audit_maintenance', 'on', true)` — и только внутри транзакции
-- (`is_local = true`). Так работают проверки, которым нужен пустой журнал.
--
-- ПОЧЕМУ ТАК, А НЕ «РАЗРЕШИТЬ ВСЕГДА». Приложение этот режим не включает НИКОГДА —
-- это проверяется отдельным тестом по исходникам. Значит, ни один рабочий запрос,
-- ни один экран и ни одно задание журнал стереть не может: для этого нужно вручную
-- войти в базу и осознанно включить режим.
CREATE OR REPLACE FUNCTION audit_log_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.audit_maintenance', true) = 'on' THEN
    RETURN NULL;
  END IF;
  RAISE EXCEPTION 'Журнал действий только дополняется: очистка запрещена (docs/production-readiness.md, B9)';
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS audit_log_no_truncate ON "audit_log";
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_no_truncate();