import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { PrismaAiActionsRepository } from "./prisma-ai-actions.repository";

it.skipIf(noTestDatabase)(
  "rechecks admin and module grants before accepting a delayed phone approval",
  async () => {
    const account_id = randomUUID();
    const user_id = randomUUID();
    const repo = new PrismaAiActionsRepository();
    await prisma.account.create({ data: { id: account_id, name: "approval" } });
    try {
      await prisma.user.create({
        data: {
          id: user_id,
          account_id,
          name: "Test",
          email: user_id + "@example.org",
          memberships: { create: { account_id, role: "ADMIN" } },
        },
      });
      const agent = await prisma.agent.create({
        data: { account_id, key: randomUUID(), name: "Test", source: "MCP" },
      });
      const action = await prisma.ai_action.create({
        data: {
          account_id,
          agent_id: agent.id,
          kind: "edit_contact",
          mode: "APPROVAL",
          status: "PENDING",
          title: "Test",
          code: "1234",
        },
      });
      const approve = () =>
        repo.transition(account_id, action.id, ["pending"], {
          status: "approved",
          asAdmin: user_id,
          decidedByUserId: user_id,
          decidedVia: "whatsapp",
          event: { type: "decided" },
        });
      await prisma.account_membership.updateMany({
        where: { account_id, user_id },
        data: { role: "USER" },
      });
      expect(await approve()).toBeNull();
      await prisma.account_membership.updateMany({
        where: { account_id, user_id },
        data: { role: "ADMIN" },
      });
      await prisma.account_feature.deleteMany({
        where: { account_id, key: "AI_ACTIONS" },
      });
      expect(await approve()).toBeNull();
      expect(
        await prisma.ai_action_event.count({ where: { account_id } }),
      ).toBe(0);
      await prisma.account_feature.create({
        data: { account_id, key: "AI_ACTIONS" },
      });
      expect((await approve())?.status).toBe("approved");
      expect(await approve()).toBeNull();
    } finally {
      await prisma.ai_action.deleteMany({ where: { account_id } });
      await prisma.agent.deleteMany({ where: { account_id } });
      await prisma.user.deleteMany({ where: { id: user_id } });
      await prisma.account.delete({ where: { id: account_id } });
    }
  },
);
