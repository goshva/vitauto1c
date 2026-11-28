-- СВЯЗИ, КОТОРЫХ НЕ ХВАТАЛО ДЛЯ СКЛАДСКОГО КОНТУРА (Fix Sprint 1).
--
-- 1. `line.parent_line_id` — строка дозаказа ссылается на строку-источник.
--    Требование ФТ v11: «недостающее количество система сама выносит новой строкой
--    заказа со статусом к дозаказу». Без ссылки непонятно, чей это дефицит (D2).
--
-- 2. `return_order.shipment_id` — возврат ссылается на исходную отгрузку.
--    Требование ФТ v18 и инвариант 4: «возврат корректно связан с исходной операцией».
--    До этого связь восстанавливалась только по строке (D14).
--
-- Обе колонки необязательные: старые записи их не имеют, и заполнять их задним числом
-- нельзя — связь либо была установлена операцией, либо её не было.
ALTER TABLE "line" ADD COLUMN IF NOT EXISTS "parent_line_id" uuid;
--> statement-breakpoint
ALTER TABLE "return_order" ADD COLUMN IF NOT EXISTS "shipment_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "line" ADD CONSTRAINT "line_parent_line_fk"
    FOREIGN KEY ("parent_line_id") REFERENCES "line"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "return_order" ADD CONSTRAINT "return_order_shipment_fk"
    FOREIGN KEY ("shipment_id") REFERENCES "shipment"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "line_parent_line_idx" ON "line" USING btree ("parent_line_id");
