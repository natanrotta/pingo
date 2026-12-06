-- A template is a name, a subject and its HTML, sent as it is: no button
-- link (`cta_url`, with UTM), no preheader, no variables. The campaign's copy
-- of the template loses the same two columns.

-- Out of DRAFT a campaign sends its own copy of the template (a draft
-- canceled never had one).
ALTER TABLE "email_campaign" DROP CONSTRAINT "email_campaign_copy_chk";
ALTER TABLE "email_campaign" ADD CONSTRAINT "email_campaign_copy_chk"
  CHECK ("status" IN ('DRAFT', 'CANCELED') OR ("subject" IS NOT NULL AND "html" IS NOT NULL));

ALTER TABLE "email_campaign"
    DROP COLUMN "preheader",
    DROP COLUMN "cta_url";

ALTER TABLE "email_template"
    DROP COLUMN "preheader",
    DROP COLUMN "cta_url";
