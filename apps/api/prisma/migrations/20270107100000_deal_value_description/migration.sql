-- A deal's own value (in cents) and description (rich text as HTML). Both
-- optional: null is "not told".

-- AlterTable
ALTER TABLE "deal" ADD COLUMN "value_cents" BIGINT,
ADD COLUMN "description" TEXT;

-- ============================================================
-- Hand-written: what Prisma cannot express.
-- ============================================================

-- Never negative, R$ 99.999.999.999,99 at most (`MAX_DEAL_VALUE_CENTS`).
ALTER TABLE "deal" ADD CONSTRAINT "deal_value_cents_chk"
  CHECK ("value_cents" IS NULL OR "value_cents" BETWEEN 0 AND 9999999999999);

-- `MAX_DEAL_DESCRIPTION_LENGTH` characters of HTML at most.
ALTER TABLE "deal" ADD CONSTRAINT "deal_description_chk"
  CHECK ("description" IS NULL OR char_length("description") <= 20000);
