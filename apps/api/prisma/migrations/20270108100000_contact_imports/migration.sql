-- Imports of contacts from a CSV file, read in the background (the
-- `contact-import` job), and the source of the contacts they create.

-- CreateEnum
CREATE TYPE "contact_import_status" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELED');

-- AlterEnum
ALTER TYPE "contact_source" ADD VALUE 'IMPORT';

-- CreateTable
CREATE TABLE "contact_import" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "status" "contact_import_status" NOT NULL DEFAULT 'PENDING',
    "file_name" TEXT NOT NULL,
    "file" BYTEA,
    "mapping" JSONB NOT NULL DEFAULT '{}',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "processed_rows" INTEGER NOT NULL DEFAULT 0,
    "created_count" INTEGER NOT NULL DEFAULT 0,
    "updated_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "error_code" TEXT,
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_import_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contact_import_account_id_created_at_id_idx" ON "contact_import"("account_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "contact_import_status_idx" ON "contact_import"("status");

-- AddForeignKey
ALTER TABLE "contact_import" ADD CONSTRAINT "contact_import_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================
-- Hand-written: what Prisma cannot express.
-- ============================================================

-- One import runs per account: two starts at once, one wins (409
-- `CONTACT_IMPORT_RUNNING`).
CREATE UNIQUE INDEX "contact_import_one_processing_uq" ON "contact_import"("account_id")
  WHERE "status" = 'PROCESSING';

-- The counters only grow, and never pass the lines read, nor these the file's.
ALTER TABLE "contact_import" ADD CONSTRAINT "contact_import_counts_chk"
  CHECK (
    "created_count" >= 0 AND "updated_count" >= 0 AND "skipped_count" >= 0
    AND "failed_count" >= 0 AND "processed_rows" >= 0
    AND "processed_rows" <= "total_rows"
    AND "created_count" + "updated_count" + "skipped_count" + "failed_count" <= "processed_rows"
  );

-- `CONTACT_IMPORT_MAX_BYTES` (5 MB) at most.
ALTER TABLE "contact_import" ADD CONSTRAINT "contact_import_file_size_chk"
  CHECK ("file" IS NULL OR octet_length("file") <= 5242880);
