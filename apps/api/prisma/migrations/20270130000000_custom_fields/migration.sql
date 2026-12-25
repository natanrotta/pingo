-- CreateEnum
CREATE TYPE "custom_field_type" AS ENUM ('TEXT', 'RICH_TEXT', 'NUMBER', 'MONETARY', 'PHONE', 'OPTION', 'MULTI_OPTION', 'DATE', 'HOUR');

-- CreateTable
CREATE TABLE "custom_field_template" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500),
    "applies_to_contacts" BOOLEAN NOT NULL DEFAULT false,
    "applies_to_deals" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "custom_field_template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_field" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "type" "custom_field_type" NOT NULL,
    "options" JSONB NOT NULL DEFAULT '[]',
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "default_value" JSONB,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "custom_field_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_custom_template" (
    "account_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "contact_custom_template_pkey" PRIMARY KEY ("contact_id","template_id")
);

-- CreateTable
CREATE TABLE "deal_custom_template" (
    "account_id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "deal_custom_template_pkey" PRIMARY KEY ("deal_id","template_id")
);

-- CreateTable
CREATE TABLE "contact_custom_value" (
    "account_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "field_id" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_custom_value_pkey" PRIMARY KEY ("contact_id","field_id")
);

-- CreateTable
CREATE TABLE "deal_custom_value" (
    "account_id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "field_id" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_custom_value_pkey" PRIMARY KEY ("deal_id","field_id")
);

-- CreateIndex
CREATE INDEX "custom_field_template_account_id_idx" ON "custom_field_template"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "custom_field_template_id_account_id_key" ON "custom_field_template"("id", "account_id");

-- CreateIndex
CREATE INDEX "custom_field_template_id_position_idx" ON "custom_field"("template_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "custom_field_id_account_id_key" ON "custom_field"("id", "account_id");

-- CreateIndex
CREATE INDEX "contact_custom_template_template_id_idx" ON "contact_custom_template"("template_id");

-- CreateIndex
CREATE INDEX "deal_custom_template_template_id_idx" ON "deal_custom_template"("template_id");

-- CreateIndex
CREATE INDEX "contact_custom_value_field_id_idx" ON "contact_custom_value"("field_id");

-- CreateIndex
CREATE INDEX "deal_custom_value_field_id_idx" ON "deal_custom_value"("field_id");

-- AddForeignKey
ALTER TABLE "custom_field_template" ADD CONSTRAINT "custom_field_template_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_field" ADD CONSTRAINT "custom_field_template_id_account_id_fkey" FOREIGN KEY ("template_id", "account_id") REFERENCES "custom_field_template"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_custom_template" ADD CONSTRAINT "contact_custom_template_contact_id_account_id_fkey" FOREIGN KEY ("contact_id", "account_id") REFERENCES "contact"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_custom_template" ADD CONSTRAINT "contact_custom_template_template_id_account_id_fkey" FOREIGN KEY ("template_id", "account_id") REFERENCES "custom_field_template"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_custom_template" ADD CONSTRAINT "deal_custom_template_deal_id_account_id_fkey" FOREIGN KEY ("deal_id", "account_id") REFERENCES "deal"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_custom_template" ADD CONSTRAINT "deal_custom_template_template_id_account_id_fkey" FOREIGN KEY ("template_id", "account_id") REFERENCES "custom_field_template"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_custom_value" ADD CONSTRAINT "contact_custom_value_contact_id_account_id_fkey" FOREIGN KEY ("contact_id", "account_id") REFERENCES "contact"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_custom_value" ADD CONSTRAINT "contact_custom_value_field_id_account_id_fkey" FOREIGN KEY ("field_id", "account_id") REFERENCES "custom_field"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_custom_value" ADD CONSTRAINT "deal_custom_value_deal_id_account_id_fkey" FOREIGN KEY ("deal_id", "account_id") REFERENCES "deal"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_custom_value" ADD CONSTRAINT "deal_custom_value_field_id_account_id_fkey" FOREIGN KEY ("field_id", "account_id") REFERENCES "custom_field"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One live name per account, whatever its case (Prisma cannot express it).
CREATE UNIQUE INDEX "custom_field_template_name_key" ON "custom_field_template" ("account_id", lower("name")) WHERE "deleted_at" IS NULL;

-- A record is born in many places (dashboard, API, import, webhooks, and SQL
-- functions such as `resolve_chat_contact`): the models of every new record are
-- linked here, once, with their default values.
CREATE FUNCTION contact_custom_defaults() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $$
BEGIN
  -- Held before their fields are read: a save that changes the type of a field
  -- waits, and then finds the answers given here.
  PERFORM 1 FROM custom_field_template
  WHERE account_id IN (SELECT account_id FROM created)
    AND applies_to_contacts AND deleted_at IS NULL
  ORDER BY id FOR SHARE;
  INSERT INTO contact_custom_template (account_id, contact_id, template_id)
  SELECT c.account_id, c.id, t.id FROM created c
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

CREATE TRIGGER contact_custom_defaults AFTER INSERT ON contact
  REFERENCING NEW TABLE AS created
  FOR EACH STATEMENT EXECUTE FUNCTION contact_custom_defaults();

CREATE FUNCTION deal_custom_defaults() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $$
BEGIN
  -- Held before their fields are read: a save that changes the type of a field
  -- waits, and then finds the answers given here.
  PERFORM 1 FROM custom_field_template
  WHERE account_id IN (SELECT account_id FROM created)
    AND applies_to_deals AND deleted_at IS NULL
  ORDER BY id FOR SHARE;
  INSERT INTO deal_custom_template (account_id, deal_id, template_id)
  SELECT d.account_id, d.id, t.id FROM created d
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

CREATE TRIGGER deal_custom_defaults AFTER INSERT ON deal
  REFERENCING NEW TABLE AS created
  FOR EACH STATEMENT EXECUTE FUNCTION deal_custom_defaults();

-- A deleted contact keeps no answer. A merged one hands its links and answers
-- to the contact that stays, whose own answers win, unless it only had the
-- default value or had the template taken out.
CREATE FUNCTION contact_custom_fields() RETURNS trigger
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
          LEFT JOIN contact_custom_template mine
            ON mine.template_id = f.template_id AND mine.contact_id = kept.contact_id
          LEFT JOIN contact_custom_template theirs
            ON theirs.template_id = f.template_id AND theirs.contact_id = NEW.id
          WHERE f.id = kept.field_id
            AND (kept.value = f.default_value
              OR (mine.deleted_at IS NOT NULL AND theirs.deleted_at IS NULL))
        );
      INSERT INTO contact_custom_template (account_id, contact_id, template_id, created_at, deleted_at)
      SELECT account_id, NEW.merged_into_id, template_id, created_at, deleted_at
      FROM contact_custom_template WHERE contact_id = NEW.id
      ON CONFLICT (contact_id, template_id) DO UPDATE SET deleted_at = NULL
        WHERE contact_custom_template.deleted_at IS NOT NULL AND EXCLUDED.deleted_at IS NULL;
    END IF;
  END IF;
  DELETE FROM contact_custom_value WHERE contact_id = NEW.id;
  DELETE FROM contact_custom_template WHERE contact_id = NEW.id;
  RETURN NULL;
END $$;

CREATE TRIGGER contact_custom_fields AFTER UPDATE OF deleted_at ON contact
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION contact_custom_fields();
