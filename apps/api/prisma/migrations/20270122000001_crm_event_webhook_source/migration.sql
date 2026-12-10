-- Hand-written: a deal made by an inbound webhook says `webhook` in its history.
ALTER TABLE "crm_event" DROP CONSTRAINT "crm_event_source_chk";
ALTER TABLE "crm_event" ADD CONSTRAINT "crm_event_source_chk" CHECK ("source" IN ('dashboard', 'mcp', 'api', 'import', 'webhook', 'system'));
