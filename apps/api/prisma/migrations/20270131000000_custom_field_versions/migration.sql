-- A record keeps the version of the model it was linked with: a save of the
-- model writes a new version, and only a link moves a record to it.

-- AlterTable
ALTER TABLE "custom_field_template" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "rollout_version" INTEGER,
ADD COLUMN "rollout_failed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "archived_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "custom_field_template_version" (
    "account_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500),
    "fields" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_field_template_version_pkey" PRIMARY KEY ("template_id","number")
);

-- AddForeignKey
ALTER TABLE "custom_field_template_version" ADD CONSTRAINT "custom_field_template_version_template_id_account_id_fkey" FOREIGN KEY ("template_id", "account_id") REFERENCES "custom_field_template"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What each model is now is its first version.
INSERT INTO "custom_field_template_version" ("account_id", "template_id", "number", "name", "description", "fields")
SELECT t."account_id", t."id", 1, t."name", t."description", COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', f."id", 'label', f."label", 'type', f."type", 'options', f."options",
      'isRequired', f."is_required"
    ) ORDER BY f."position")
    FROM "custom_field" f WHERE f."template_id" = t."id" AND f."deleted_at" IS NULL
  ), '[]'::jsonb)
FROM "custom_field_template" t;

-- AlterTable: every link has the first version; a new one says its own.
ALTER TABLE "contact_custom_template" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "hidden_field_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "contact_custom_template" ALTER COLUMN "version" DROP DEFAULT;

ALTER TABLE "deal_custom_template" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "hidden_field_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "deal_custom_template" ALTER COLUMN "version" DROP DEFAULT;

-- DropIndex
DROP INDEX "contact_custom_template_template_id_idx";

-- DropIndex
DROP INDEX "deal_custom_template_template_id_idx";

-- CreateIndex
CREATE INDEX "contact_custom_template_template_id_version_idx" ON "contact_custom_template"("template_id", "version");

-- CreateIndex
CREATE INDEX "deal_custom_template_template_id_version_idx" ON "deal_custom_template"("template_id", "version");

-- AddForeignKey
ALTER TABLE "contact_custom_template" ADD CONSTRAINT "contact_custom_template_template_id_version_fkey" FOREIGN KEY ("template_id", "version") REFERENCES "custom_field_template_version"("template_id", "number") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_custom_template" ADD CONSTRAINT "deal_custom_template_template_id_version_fkey" FOREIGN KEY ("template_id", "version") REFERENCES "custom_field_template_version"("template_id", "number") ON DELETE NO ACTION ON UPDATE CASCADE;

-- An archived model never applies by itself (Prisma cannot express it).
ALTER TABLE "custom_field_template" ADD CONSTRAINT "custom_field_template_archived_check"
  CHECK ("archived_at" IS NULL OR NOT ("applies_to_contacts" OR "applies_to_deals"));

-- The same triggers, with the version each link is born with.
CREATE OR REPLACE FUNCTION contact_custom_defaults() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $$
BEGIN
  -- Held before they are read: a save of the model waits, so its version, its
  -- fields and their default values are of the same save.
  PERFORM 1 FROM custom_field_template
  WHERE account_id IN (SELECT account_id FROM created)
    AND applies_to_contacts AND deleted_at IS NULL
  ORDER BY id FOR SHARE;
  INSERT INTO contact_custom_template (account_id, contact_id, template_id, version)
  SELECT c.account_id, c.id, t.id, t.version FROM created c
  JOIN custom_field_template t ON t.account_id = c.account_id
    AND t.applies_to_contacts AND t.deleted_at IS NULL
  WHERE c.deleted_at IS NULL;
  INSERT INTO contact_custom_value (account_id, contact_id, field_id, value)
  SELECT c.account_id, c.id, f.id, f.default_value FROM created c
  JOIN custom_field_template t ON t.account_id = c.account_id
    AND t.applies_to_contacts AND t.deleted_at IS NULL
  JOIN custom_field f ON f.template_id = t.id
    AND f.default_value IS NOT NULL AND f.deleted_at IS NULL
  WHERE c.deleted_at IS NULL;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION deal_custom_defaults() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $$
BEGIN
  -- Held before they are read: a save of the model waits, so its version, its
  -- fields and their default values are of the same save.
  PERFORM 1 FROM custom_field_template
  WHERE account_id IN (SELECT account_id FROM created)
    AND applies_to_deals AND deleted_at IS NULL
  ORDER BY id FOR SHARE;
  INSERT INTO deal_custom_template (account_id, deal_id, template_id, version)
  SELECT d.account_id, d.id, t.id, t.version FROM created d
  JOIN custom_field_template t ON t.account_id = d.account_id
    AND t.applies_to_deals AND t.deleted_at IS NULL;
  INSERT INTO deal_custom_value (account_id, deal_id, field_id, value)
  SELECT d.account_id, d.id, f.id, f.default_value FROM created d
  JOIN custom_field_template t ON t.account_id = d.account_id
    AND t.applies_to_deals AND t.deleted_at IS NULL
  JOIN custom_field f ON f.template_id = t.id
    AND f.default_value IS NOT NULL AND f.deleted_at IS NULL;
  RETURN NULL;
END $$;

-- A deleted contact keeps no answer. A merged one hands its links and answers
-- to the contact that stays, which keeps its own version of each model and its
-- own answers, unless one was only the default value or was off its screen (the
-- model or the field taken out) while the other's was on.
CREATE OR REPLACE FUNCTION contact_custom_fields() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $$
BEGIN
  IF NEW.merged_into_id IS NOT NULL THEN
    -- The same lock, for the same reason, as `contact_deals`.
    PERFORM 1 FROM contact
    WHERE id = NEW.merged_into_id AND deleted_at IS NULL
    FOR NO KEY UPDATE;
    IF FOUND THEN
      -- Before the links, whose state says which answers were on show.
      INSERT INTO contact_custom_value AS kept (account_id, contact_id, field_id, value, updated_at)
      SELECT account_id, NEW.merged_into_id, field_id, value, updated_at
      FROM contact_custom_value WHERE contact_id = NEW.id
      ON CONFLICT (contact_id, field_id) DO UPDATE
        SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at
        WHERE EXISTS (
          SELECT 1 FROM custom_field f
          JOIN contact_custom_template theirs
            ON theirs.template_id = f.template_id AND theirs.contact_id = NEW.id
          LEFT JOIN contact_custom_template mine
            ON mine.template_id = f.template_id AND mine.contact_id = kept.contact_id
          WHERE f.id = kept.field_id
            AND theirs.deleted_at IS NULL
            AND f.id <> ALL (theirs.hidden_field_ids)
            AND (kept.value = f.default_value
              OR mine.deleted_at IS NOT NULL
              OR f.id = ANY (mine.hidden_field_ids))
        );
      INSERT INTO contact_custom_template AS mine (account_id, contact_id, template_id, version, hidden_field_ids, created_at, deleted_at)
      SELECT account_id, NEW.merged_into_id, template_id, version, hidden_field_ids, created_at, deleted_at
      FROM contact_custom_template WHERE contact_id = NEW.id
      ON CONFLICT (contact_id, template_id) DO UPDATE SET
        deleted_at = NULL,
        version = CASE WHEN mine.deleted_at IS NULL
          THEN mine.version ELSE EXCLUDED.version END,
        -- A field taken out here comes back with the answer the other had.
        hidden_field_ids = CASE WHEN mine.deleted_at IS NULL
          THEN ARRAY(
            SELECT hidden.id FROM unnest(mine.hidden_field_ids) AS hidden (id)
            WHERE hidden.id = ANY (EXCLUDED.hidden_field_ids)
              OR NOT EXISTS (
                SELECT 1 FROM contact_custom_value v
                WHERE v.contact_id = NEW.id AND v.field_id = hidden.id
              )
          )
          ELSE EXCLUDED.hidden_field_ids END
        WHERE EXCLUDED.deleted_at IS NULL;
    END IF;
  END IF;
  DELETE FROM contact_custom_value WHERE contact_id = NEW.id;
  DELETE FROM contact_custom_template WHERE contact_id = NEW.id;
  RETURN NULL;
END $$;
