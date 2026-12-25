-- The work of the agent's queue an action answers, and the call that did it:
-- the same call for the same work runs once.
--
-- Additive: the version before this one writes neither column. To go back to it
-- there is nothing to undo.
ALTER TABLE "ai_action" ADD COLUMN "work_id" TEXT,
  ADD COLUMN "work_call" TEXT;

-- What was done about a work.
CREATE INDEX "ai_action_work_id_idx" ON "ai_action"("work_id");

ALTER TABLE "ai_action" ADD CONSTRAINT "ai_action_work_id_fkey"
  FOREIGN KEY ("work_id") REFERENCES "agent_work"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written: one call of a work that was done or may still be, a handoff
-- included. One that failed, was refused, expired or was called off may be made
-- again.
CREATE UNIQUE INDEX "ai_action_work_call_key"
  ON "ai_action"("work_id", "work_call")
  WHERE "work_call" IS NOT NULL
    AND "status" IN (
      'PENDING', 'APPROVED', 'EXECUTING', 'UNCONFIRMED', 'EXECUTED',
      'HANDOFF_OPEN', 'HANDOFF_ASSUMED', 'HANDOFF_CLOSED'
    );

-- The agents there are: who may not edit a contact or a deal, or asks first,
-- does not get to fill in its custom fields without asking.
UPDATE "agent"
SET "policy" = "policy"
  || CASE WHEN "policy" ? 'edit_contact'
     THEN jsonb_build_object('fill_contact_fields', "policy" -> 'edit_contact')
     ELSE '{}'::jsonb END
  || CASE WHEN "policy" ? 'edit_deal'
     THEN jsonb_build_object('fill_deal_fields', "policy" -> 'edit_deal')
     ELSE '{}'::jsonb END
WHERE "policy" ?| ARRAY['edit_contact', 'edit_deal'];
