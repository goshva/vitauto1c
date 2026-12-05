-- БТ п.20 / ФТ v2 п.20: автор строки (кто создал позицию). Зеркало корневой
-- директории миграций (паритет артефактов db/migrations и proto/db/migrations).
ALTER TABLE "line" ADD COLUMN IF NOT EXISTS "author_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "line" ADD CONSTRAINT "line_author_fk"
    FOREIGN KEY ("author_id") REFERENCES "app_user"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
COMMENT ON COLUMN "line"."author_id" IS 'Автор строки (кто создал позицию) — БТ п.20';