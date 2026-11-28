DROP INDEX "idempotency_key_uniq";--> statement-breakpoint
ALTER TABLE "idempotency_key" ALTER COLUMN "status" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "idempotency_key" ALTER COLUMN "body" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "idempotency_key" ADD COLUMN "body_hash" text;--> statement-breakpoint
-- Старый индекс был НЕ уникальным, поэтому дубли одного ключа могли накопиться.
-- Оставляем свежую строку по каждому ключу: иначе создание уникального индекса упадёт.
DELETE FROM "idempotency_key" a USING "idempotency_key" b
 WHERE a.id <> b.id AND a.key = b.key AND a.method = b.method AND a.path = b.path
   AND a.created_at < b.created_at;--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_key_uniq" ON "idempotency_key" USING btree ("key","method","path");
