import { Router } from "express";
import { requireFeature } from "../middlewares/account-access";

// Additional action requirements. Module guards still apply on the mount.
export const actionPermissions = Router();
const routes = actionPermissions;
const emailAdmin = requireFeature("EMAIL_MARKETING", true);
const aiAdmin = requireFeature("AI_ACTIONS", true);
const leadAdmin = requireFeature("PIPELINE_WEBHOOKS", true);
const contacts = requireFeature("CONTACTS");
const campaigns = "/email-marketing/campaigns";

routes.use("/email-marketing/connection", emailAdmin);
routes.post([campaigns, campaigns + "/audience"], contacts);
routes.patch(campaigns + "/:id", contacts);
routes.get("/email-marketing/contacts/:id/emails", contacts);
for (const action of ["schedule", "start", "resume"]) {
  routes.post(campaigns + "/:id/" + action, emailAdmin, contacts);
}
for (const action of ["unschedule", "pause", "cancel"]) {
  routes.post(campaigns + "/:id/" + action, emailAdmin);
}
routes.post("/ai/agents", aiAdmin);
routes.patch("/ai/agents/:id", aiAdmin);
routes.delete("/ai/agents/:id", aiAdmin);
routes.use("/ai/agents/:id/works", aiAdmin);
for (const answer of ["approve", "confirm", "retry"]) {
  routes.post("/ai/actions/:id/" + answer, aiAdmin);
}
routes.use("/ai/notifications", aiAdmin);
routes.put("/pipeline/pipelines/:id/stalled", requireFeature("PIPELINE", true));
routes.get("/pipeline/webhooks/assignees", leadAdmin);
routes.put("/pipeline/webhooks/:id/assignee", leadAdmin);
routes.post("/official/templates/sync", requireFeature("TEMPLATES", true));
routes.post("/official/devices/:id/messages", (req, res, next) =>
  req.body?.message?.type === "template"
    ? requireFeature("TEMPLATES")(req, res, next)
    : next(),
);
