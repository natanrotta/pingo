-- A work can also be of a device: the chats of the agent that wait there.
-- NOT VALID first, so that the scan of the rows does not block who writes: the
-- new list only adds to the old one.
ALTER TABLE "agent_work" DROP CONSTRAINT "agent_work_subject_chk";
ALTER TABLE "agent_work" ADD CONSTRAINT "agent_work_subject_chk" CHECK (
  "subject_type" IN ('deal', 'contact', 'chat', 'action', 'batch', 'device')) NOT VALID;
ALTER TABLE "agent_work" VALIDATE CONSTRAINT "agent_work_subject_chk";
