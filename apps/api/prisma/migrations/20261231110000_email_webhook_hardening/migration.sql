-- E-mail Etapa 3, hardening of the MillionSend webhook.

-- The click a machine made (`email.prefetched`), kept so that its
-- `email.clicked` (and the open it implies) arriving later is not counted.
ALTER TABLE "email_campaign_recipient"
    ADD COLUMN "click_retracted_at" TIMESTAMP(3);

-- When "Testar conexão" last took the connection out of a pause: a
-- `deliverability.paused` from before it never pauses it again.
ALTER TABLE "millionsend_connector_auth"
    ADD COLUMN "resumed_at" TIMESTAMP(3);
