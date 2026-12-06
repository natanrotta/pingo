import { randomBytes } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { AesGcmContentCipher } from "@core/provider/cipher/aes-gcm-content-cipher";
import { noTestDatabase } from "@test/database";
import { PrismaEmailConnectionsRepository } from "./prisma-email-connections.repository";
import { PrismaEmailTemplatesRepository } from "./prisma-email-templates.repository";

describe.skipIf(noTestDatabase)("Prisma e-mail marketing (Postgres)", () => {
  const cipher = new AesGcmContentCipher(randomBytes(32).toString("base64"));
  const connections = new PrismaEmailConnectionsRepository(cipher);
  const templates = new PrismaEmailTemplatesRepository();
  let accountId: string;
  let otherId: string;

  const data = {
    apiKey: "ms_db_spec_key_1234",
    fromName: "Cuidda",
    fromEmail: "a@cuidda.digital",
    replyTo: null,
    domain: "cuidda.digital",
    providerDomainId: "d1",
    planDailyLimit: 100,
  };

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "email" } })).id;
    otherId = (await prisma.account.create({ data: { name: "other" } })).id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherId] } },
    });
  });

  it("keeps one connection per account, the key sealed for that account only", async () => {
    await connections.save(accountId, data);
    await connections.save(accountId, {
      ...data,
      apiKey: "ms_second_key_9999",
    });

    const rows = await prisma.millionsend_connector_auth.findMany({
      where: { account_id: accountId },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.api_key_encrypted).not.toContain("ms_second");
    expect(rows[0]!.api_key_last4).toBe("9999");
    expect((await connections.findWithKey(accountId))?.apiKey).toBe(
      "ms_second_key_9999",
    );
    // Copied to another account, the seal does not open.
    expect(
      cipher.open(`millionsend:${otherId}`, rows[0]!.api_key_encrypted),
    ).toBeNull();
    await expect(
      prisma.millionsend_connector_auth.create({
        data: {
          account_id: accountId,
          api_key_encrypted: "x",
          api_key_last4: "x",
          from_name: "x",
          from_email: "x@x.com",
          domain: "x.com",
          provider_domain_id: "x",
          plan_daily_limit: 100,
        },
      }),
    ).rejects.toThrow();

    expect(await connections.find(otherId)).toBeNull();
    expect(
      await connections.updateSender(otherId, { fromName: "x" }),
    ).toBeNull();
    await connections.recordCheck(accountId, { status: "INVALID" });
    expect((await connections.find(accountId))?.status).toBe("INVALID");
    await connections.recordCheck(accountId, { domainVerified: false });
    expect((await connections.find(accountId))?.toDTO(null)).toMatchObject({
      domainVerifiedAt: null,
      status: "INVALID",
    });
    await connections.recordCheck(accountId, {
      status: "ACTIVE",
      domainVerified: true,
    });
    expect(
      (await connections.find(accountId))?.toDTO(null).domainVerifiedAt,
    ).toEqual(expect.any(String));
    expect(await connections.delete(accountId)).toBe(true);
    expect(await connections.find(accountId)).toBeNull();
  });

  it("keeps the user's daily limit within the plan's quota", async () => {
    // A new connection sends the plan's quota a day.
    expect(
      (await connections.save(accountId, { ...data, planDailyLimit: 300 }))
        .dailyLimit,
    ).toBe(300);
    expect(
      (await connections.updateSender(accountId, { dailyLimit: 50 }))
        ?.dailyLimit,
    ).toBe(50);
    // A replaced key keeps the user's choice while the plan allows it.
    const replaced = await connections.save(accountId, {
      ...data,
      planDailyLimit: 200,
    });
    expect([replaced.dailyLimit, replaced.planDailyLimit]).toEqual([50, 200]);
    // A smaller plan lowers it; a bigger one never raises it.
    const lowered = await connections.recordCheck(accountId, {
      planDailyLimit: 20,
    });
    expect([lowered?.dailyLimit, lowered?.planDailyLimit]).toEqual([20, 20]);
    const raised = await connections.recordCheck(accountId, {
      planDailyLimit: 500,
    });
    expect([raised?.dailyLimit, raised?.planDailyLimit]).toEqual([20, 500]);
    // A check without a plan changes neither.
    expect(
      (await connections.recordCheck(accountId, { status: "ACTIVE" }))
        ?.planDailyLimit,
    ).toBe(500);
    expect(
      await connections.recordCheck(otherId, { planDailyLimit: 1 }),
    ).toBeNull();
  });

  it("soft-deletes templates, lists the live ones by last edit, and scopes by account", async () => {
    const template = {
      subject: "Oi",
      html: "<p>a</p>",
    };
    const first = await templates.create(accountId, { ...template, name: "A" });
    const second = await templates.create(accountId, {
      ...template,
      name: "B",
    });
    await templates.create(otherId, { ...template, name: "Alheio" });
    await templates.update(accountId, first.id, { subject: "editado" });

    expect(
      (await templates.list(accountId)).map((t) => t.toJSON().name),
    ).toEqual(["A", "B"]);
    expect(await templates.findById(otherId, first.id)).toBeNull();
    expect(await templates.update(otherId, first.id, { name: "x" })).toBeNull();
    expect(await templates.softDelete(otherId, first.id)).toBe(false);

    expect(await templates.softDelete(accountId, second.id)).toBe(true);
    expect(await templates.softDelete(accountId, second.id)).toBe(false);
    expect(await templates.findById(accountId, second.id)).toBeNull();
    expect(
      await templates.update(accountId, second.id, { name: "x" }),
    ).toBeNull();
    expect((await templates.list(accountId)).map((t) => t.id)).toEqual([
      first.id,
    ]);
    const row = await prisma.email_template.findUnique({
      where: { id: second.id },
    });
    expect(row?.deleted_at).toBeInstanceOf(Date);
  });
});
