-- БТ п.20 / ФТ v2 п.20: автор строки (кто создал позицию).
--
-- Колонка уже ЗАПИСЫВАЕТСЯ приложением: reserve.ts вставляет author_id в строку
-- дозаказа, документы пишут author_id в свои таблицы. Но в наборе миграций её не
-- было — БД отставала от кода: вставка строки дозаказа резерва падала
-- «column "author_id" of relation "line" does not exist» (42 поваленных теста:
-- doc-authors 4, returns-find автор, stock-contour 3 «частичный резерв»).
--
-- Артефакт (миграция) приводится к источнику (приложение + тест БТ п.20).
-- Новое бизнес-правило не вводится: nullable, существующие строки остаются NULL.
ALTER TABLE "line" ADD COLUMN IF NOT EXISTS "author_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "line" ADD CONSTRAINT "line_author_fk"
    FOREIGN KEY ("author_id") REFERENCES "app_user"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
COMMENT ON COLUMN "line"."author_id" IS 'Автор строки (кто создал позицию) — БТ п.20';