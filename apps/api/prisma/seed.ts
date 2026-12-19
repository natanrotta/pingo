/* eslint-disable no-console -- CLI script: console output is the intended UX */
/**
 * Local seed: the test user every dev environment has.
 *
 *   · email:    demo@example.com
 *   · password: Demo1234!
 *
 * Its account also gets two e-mail templates ("Boas-vindas", "Promoção") and
 * a contact ("Contato Demo", at Amazon SES's mailbox simulator), each created
 * only when the account has none live with that name / e-mail.
 *
 * `yarn dev` runs it on every start (`db:prepare`), so it is idempotent: it
 * creates the user, or puts an existing one back in a state that can sign in
 * (password, active, e-mail verified, not deleted). The user's devices,
 * messages and sessions are left alone. It refuses any database that is not
 * local (see src/core/database/local-database-guard.ts).
 */
import "dotenv/config";
import * as bcrypt from "bcrypt";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertLocalDatabase } from "../src/core/database/local-database-guard";
import {
  SEED_DEMO_CONTACT,
  SEED_EMAIL_TEMPLATES,
} from "../src/modules/email-marketing/util/seed-email-templates";

assertLocalDatabase(process.env);

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const DEMO_EMAIL = "demo@example.com";
const DEMO_PASSWORD = "Demo1234!";

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {
      password: passwordHash,
      status: "ACTIVE",
      email_verified: true,
      deleted_at: null,
      account: { update: { deleted_at: null } },
    },
    create: {
      name: "Demo User",
      email: DEMO_EMAIL,
      password: passwordHash,
      status: "ACTIVE",
      email_verified: true,
      language: "pt-BR",
      // Every user belongs to a tenant account (BASELINE R1). MVP is 1:1.
      account: { create: { name: "Demo User" } },
    },
  });

  console.log(`Seeded demo user: ${user.email} (password: ${DEMO_PASSWORD})`);

  await prisma.account_membership.upsert({where:{account_id_user_id:{account_id:user.account_id,user_id:user.id}},create:{account_id:user.account_id,user_id:user.id,role:"ADMIN",is_owner:true},update:{}})
 await seedEmailMarketing(user.account_id);
}

/** Creates what is missing; what exists (edited or not) is left alone. */
async function seedEmailMarketing(accountId: string): Promise<void> {
  for (const template of SEED_EMAIL_TEMPLATES) {
    const existing = await prisma.email_template.findFirst({
      where: { account_id: accountId, name: template.name, deleted_at: null },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.email_template.create({
      data: { account_id: accountId, ...template },
    });
    console.log(`Seeded e-mail template: ${template.name}`);
  }

  const contact = await prisma.contact.findFirst({
    where: {
      account_id: accountId,
      email: SEED_DEMO_CONTACT.email,
      deleted_at: null,
    },
    select: { id: true },
  });
  if (!contact) {
    await prisma.contact.create({
      data: {
        account_id: accountId,
        name: SEED_DEMO_CONTACT.name,
        email: SEED_DEMO_CONTACT.email,
        source: "MANUAL",
      },
    });
    console.log(`Seeded contact: ${SEED_DEMO_CONTACT.name}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
