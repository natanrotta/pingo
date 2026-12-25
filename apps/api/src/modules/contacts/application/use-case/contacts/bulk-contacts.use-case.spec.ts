import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { BulkContactsUseCase } from "./bulk-contacts.use-case";

describe("BulkContactsUseCase", () => {
  let tags: InMemoryTagsRepository;
  let contacts: InMemoryContactsRepository;
  let sut: BulkContactsUseCase;
  let ids: string[];
  let first: string;
  let second: string;
  let theirs: string;

  const add = (accountId: string, email: string) =>
    contacts.create({
      accountId,
      name: email,
      nameSource: "USER",
      email,
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });

  beforeEach(async () => {
    tags = new InMemoryTagsRepository();
    contacts = new InMemoryContactsRepository(tags);
    sut = new BulkContactsUseCase(contacts, tags);
    theirs = (await add("b", "c@x.com")).id;
    first = (await add("a", "a@x.com")).id;
    second = (await add("a", "b@x.com")).id;
    ids = [first, second, theirs];
  });

  it("adds and removes a tag on the account's contacts only", async () => {
    const tag = tags.seed({ accountId: "a" });
    await expect(
      sut.execute({
        accountId: "a",
        contactIds: ids,
        action: "addTag",
        tagId: tag.id,
        origin: SYSTEM_ORIGIN,
      }),
    ).resolves.toEqual({ affected: 2 });
    expect(contacts.rows.get(theirs)?.tagIds).toEqual([]);
    await expect(
      sut.execute({
        accountId: "a",
        contactIds: [first],
        action: "removeTag",
        tagId: tag.id,
        origin: SYSTEM_ORIGIN,
      }),
    ).resolves.toEqual({ affected: 1 });
    expect(contacts.rows.get(second)?.tagIds).toEqual([tag.id]);
  });

  it("deletes the account's contacts only", async () => {
    await expect(
      sut.execute({
        accountId: "a",
        contactIds: ids,
        action: "delete",
        origin: SYSTEM_ORIGIN,
      }),
    ).resolves.toEqual({ affected: 2 });
    expect(contacts.rows.get(theirs)?.deletedAt).toBeNull();
  });

  it("is one mass operation, with a line per contact it changed", async () => {
    const tag = tags.seed({ accountId: "a", label: "VIP" });
    const run = (action: "addTag" | "delete", contactIds = ids) =>
      sut.execute({
        accountId: "a",
        contactIds,
        action,
        ...(action === "addTag" && { tagId: tag.id }),
        origin: userOrigin("u-1"),
      });
    await run("addTag", [first]);
    contacts.events.length = 0;
    await run("addTag");
    await run("delete");
    const about = contacts.events.map(({ type, contactId }) => [
      type,
      contactId,
    ]);
    expect(about).toEqual([
      ["contact.tagged", second],
      ["contact.deleted", first],
      ["contact.deleted", second],
    ]);
    const batches = contacts.events.map(({ origin }) => origin.batchId);
    expect(batches[1]).toEqual(expect.any(String));
    expect(batches[1]).toBe(batches[2]);
    expect(batches[0]).not.toBe(batches[1]);
    expect(contacts.events[0]?.origin).toMatchObject(userOrigin("u-1"));
  });

  it("refuses another account's tag, or none", async () => {
    const alien = tags.seed({ accountId: "b" });
    await expect(
      sut.execute({
        accountId: "a",
        contactIds: ids,
        action: "addTag",
        tagId: alien.id,
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
    await expect(
      sut.execute({
        accountId: "a",
        contactIds: ids,
        action: "removeTag",
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
  });
});
