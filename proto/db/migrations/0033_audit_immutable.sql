-- ЖУРНАЛ ДЕЙСТВИЙ ТОЛЬКО ДОПОЛНЯЕТСЯ.
--
-- Находка B9 аудита (docs/production-readiness.md): триггеров на `audit_log` не было
-- ни одного, то есть журнал можно было переписать или удалить SQL-ом. Как доказательство
-- («кто изменил цену», «кто закрыл наряд») он в таком виде не годится.
--
-- ЧТО ЗАПРЕЩЕНО: UPDATE и DELETE построчно. Что остаётся: INSERT (журнал пополняется) и
-- TRUNCATE — он срабатывает на таблицу, а не на строки, и им пользуются проверки, которым
-- нужен пустой журнал. Это осознанная граница: «стереть всё» — это действие администратора
-- базы, а не правка истории.
CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Журнал действий только дополняется: изменение и удаление записей запрещены (docs/production-readiness.md, B9)';
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS audit_log_no_change ON "audit_log";
--> statement-breakpoint
CREATE TRIGGER audit_log_no_change
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
