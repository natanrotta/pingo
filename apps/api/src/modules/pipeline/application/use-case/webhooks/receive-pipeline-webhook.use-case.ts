import type { ILeadReceipts } from "@shared/provider/event-inbox.interface";
import { createHash, timingSafeEqual } from "node:crypto";
import { inject, injectable } from "tsyringe";
import type { PipelineWebhookReceiptDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import {
  contactNotFound,
  contactPhoneTaken,
} from "@modules/contacts/application/service/contact-errors";
import type { Contact } from "@modules/contacts/domain/entity/contact.entity";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import {
  isJsonObject,
  readWebhookContact,
  type WebhookContact,
} from "@modules/pipeline/application/service/pipeline-webhook-contact.builder";
import { PipelineWebhookCustomFields } from "@modules/pipeline/application/service/pipeline-webhook-custom-fields";
import { isWebhookPublicId } from "@modules/pipeline/application/service/pipeline-webhook-key.generator";
import {
  type PipelineWebhookConfig,
  webhookTokenContext,
} from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import {
  pipelineWebhookContactUnreachable,
  pipelineWebhookNotFound,
  pipelineWebhookPaused,
  pipelineWebhookPayloadInvalid,
  pipelineWebhookTokenInvalid,
} from "@modules/pipeline/domain/value-object/pipeline-errors";
import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import { CreateDealUseCase } from "../deals/create-deal.use-case";
import { LeadArrivalService } from "@modules/pipeline/application/service/lead-arrival.service";
import { openDealOf, webhookDealStage } from "./pipeline-webhook-form";

export interface ReceivePipelineWebhookInput {
  /** From the URL. */
  publicId: string;
  /** `Authorization: Bearer`, else `?token=`; null when neither came. */
  token: string | null;
  /** The parsed body, whatever it is. */
  payload: unknown;
  idempotencyKey?: string;
}

/** Nobody in particular wrote it: the sender of a form, through Pingo. */
const WEBHOOK_ORIGIN: ChangeOrigin = { actor: null, source: "webhook" };

const isTaken = (error: unknown): boolean =>
  error instanceof AppError &&
  (error.code === ErrorCodes.CONTACT_EMAIL_TAKEN ||
    error.code === ErrorCodes.CONTACT_PHONE_TAKEN);

/** Equal in constant time: both are hashed to the same length first. */
const sameToken = (given: string, expected: string): boolean =>
  timingSafeEqual(
    createHash("sha256").update(given).digest(),
    createHash("sha256").update(expected).digest(),
  );

/**
 * One submission to a webhook's public URL. The config comes from the cache
 * (the repository's decorator); then, in this order: an unknown public id is
 * 404 `PIPELINE_WEBHOOK_NOT_FOUND`, a paused webhook 409
 * `PIPELINE_WEBHOOK_PAUSED`, a token missing or wrong 401
 * `PIPELINE_WEBHOOK_TOKEN_INVALID`, a body that is not a JSON object 422
 * `PIPELINE_WEBHOOK_PAYLOAD_INVALID`, and mapped keys with neither a valid
 * phone nor an e-mail 422 `PIPELINE_WEBHOOK_CONTACT_UNREACHABLE`.
 *
 * A submission that passes is counted before anything is written: the count
 * is one statement on an active webhook, so one paused or deleted since its
 * config was cached is refused here, and nothing is made. Then the contact:
 * with `reuseContact`, the live one with the e-mail (else the phone) gets
 * what it lacks and the tags, like an import line; otherwise, or with no
 * match, a new one (`source: WEBHOOK`), and a taken e-mail or phone is the
 * usual 409. In `CONTACT_AND_DEAL`, a contact with an open deal in the
 * pipeline keeps it; else an open deal goes to the top of the stage picked
 * (the entry stage when that one is gone), its history saying `webhook`.
 * Tags deleted since the webhook was saved are skipped. Custom fields come
 * after the contact and after the deal (`PipelineWebhookCustomFields`), the
 * ones of a deal kept included; the ones not taken only show in
 * `skippedKeys`. The deal goes to who the webhook gives its leads to, and
 * every submission taken leaves a `lead.received` (`LeadArrivalService`), even
 * one that made nothing new. Nothing of the body is logged.
 */
@injectable()
export class ReceivePipelineWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineWebhooksRepository)
    private readonly webhooks: IPipelineWebhooksRepository,
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(CreateDealUseCase)
    private readonly createDeal: CreateDealUseCase,
    @inject(PipelineWebhookCustomFields)
    private readonly customFields: PipelineWebhookCustomFields,
    @inject(LeadArrivalService)
    private readonly arrivals: LeadArrivalService,
    @inject(DI_TOKENS.EventInbox) private readonly receipts: ILeadReceipts,
  ) {}

  async execute({
    publicId,
    token,
    payload,
    idempotencyKey,
  }: ReceivePipelineWebhookInput): Promise<PipelineWebhookReceiptDTO> {
    // A made-up id is not looked up: nothing to read, nothing to cache.
    const config = isWebhookPublicId(publicId)
      ? await this.webhooks.findConfigInternal(publicId)
      : null;
    if (!config) throw pipelineWebhookNotFound();
    if (!config.isActive) throw pipelineWebhookPaused();
    this.assertToken(config, token);
    if (!isJsonObject(payload)) throw pipelineWebhookPayloadInvalid();
    const read = readWebhookContact(config.fields, payload);
    if (!read.email && !read.phone) throw pipelineWebhookContactUnreachable();

    const run = () => this.accept(config, publicId, read, payload);
    if (idempotencyKey === undefined) return run();
    if (!idempotencyKey.trim() || idempotencyKey.length > 200)
      throw pipelineWebhookPayloadInvalid();
    return this.receipts.once(
      config.accountId,
      publicId,
      idempotencyKey,
      payload,
      run,
    );
  }
  private async accept(
    config: PipelineWebhookConfig,
    publicId: string,
    read: WebhookContact,
    payload: Record<string, unknown>,
  ): Promise<PipelineWebhookReceiptDTO> {
    const receipt = await this.webhooks.recordReceiptInternal(
      publicId,
      new Date(),
    );
    if (receipt === "gone") throw pipelineWebhookNotFound();
    if (receipt === "paused") throw pipelineWebhookPaused();

    const { accountId, pipelineId } = config;
    const stage =
      config.mode === "CONTACT_AND_DEAL"
        ? webhookDealStage(
            await this.stages.listByPipeline(accountId, pipelineId),
            config.stageId,
          )
        : null;
    // The pipeline went with its webhooks after the count.
    if (config.mode === "CONTACT_AND_DEAL" && !stage) {
      throw pipelineWebhookNotFound();
    }

    const live = await this.liveTags(accountId, [
      ...config.contactTagIds,
      ...config.dealTagIds,
    ]);
    const { contact, created } = await this.upsertContact(
      accountId,
      config,
      read,
      config.contactTagIds.filter((id) => live.has(id)),
    );
    const fill = (kind: "contact" | "deal", id: string, isNew: boolean) =>
      this.customFields.fill(
        { kind, accountId, id },
        isNew,
        config.fields,
        payload,
        WEBHOOK_ORIGIN,
      );
    const assignee = await this.arrivals.assigneeFor(config);
    if (!stage) {
      const lead = {
        contactId: contact.id,
        contactCreated: created,
        dealId: null,
        dealCreated: false,
      };
      await this.arrivals.record(config, lead, assignee, WEBHOOK_ORIGIN);
      return {
        ...lead,
        skippedKeys: await fill("contact", contact.id, created),
      };
    }

    const open = created
      ? null
      : await openDealOf(this.deals, accountId, pipelineId, contact.id);
    const dealId =
      open ??
      (
        await this.createDeal.execute({
          accountId,
          pipelineId,
          origin: WEBHOOK_ORIGIN,
          contactId: contact.id,
          stageId: stage.id,
          status: "OPEN",
          assignee,
          tagIds: config.dealTagIds.filter((id) => live.has(id)),
        })
      ).id;
    const lead = {
      contactId: contact.id,
      contactCreated: created,
      dealId,
      dealCreated: !open,
    };
    await this.arrivals.record(config, lead, assignee, WEBHOOK_ORIGIN);
    // Last, so that a failure here never costs the deal: sent again, it finds
    // both and goes on.
    const skippedKeys = new Set([
      ...(await fill("contact", contact.id, created)),
      ...(await fill("deal", dealId, !open)),
    ]);
    return { ...lead, skippedKeys: [...skippedKeys] };
  }

  /** A webhook with a token takes only that one; a sealed token that no
   *  longer opens (another key) refuses every submission. */
  private assertToken(
    config: PipelineWebhookConfig,
    given: string | null,
  ): void {
    if (!config.sealedToken) return;
    const expected = this.cipher.open(
      webhookTokenContext(config.publicId),
      config.sealedToken,
    );
    if (!expected || !given || !sameToken(given, expected)) {
      throw pipelineWebhookTokenInvalid();
    }
  }

  private async liveTags(
    accountId: string,
    tagIds: string[],
  ): Promise<Set<string>> {
    if (tagIds.length === 0) return new Set();
    const found = await this.tags.findByIds(accountId, [...new Set(tagIds)]);
    return new Set(found.map(({ id }) => id));
  }

  private async upsertContact(
    accountId: string,
    config: PipelineWebhookConfig,
    read: WebhookContact,
    tagIds: string[],
  ): Promise<{ contact: Contact; created: boolean }> {
    const find = () =>
      this.contacts.findForImport(
        accountId,
        read.email,
        read.phone?.e164 ?? null,
      );
    if (config.reuseContact) {
      const match = await find();
      if (match) {
        const contact = await this.fill(accountId, match, read, tagIds);
        return { contact, created: false };
      }
    }
    try {
      const contact = await this.contacts.create({
        accountId,
        // With no name, the e-mail or the number stands in for one, which
        // the channel may still replace.
        name: read.name ?? read.email ?? read.phone?.e164 ?? "",
        nameSource: read.name ? "USER" : "CHANNEL",
        email: read.email,
        phone: read.phone,
        tagIds,
        source: "WEBHOOK",
        origin: WEBHOOK_ORIGIN,
      });
      return { contact, created: true };
    } catch (error) {
      // Another submission made it meanwhile: reuse theirs.
      if (!config.reuseContact || !isTaken(error)) throw error;
      const raced = await find();
      if (!raced) throw error;
      const contact = await this.fill(accountId, raced, read, tagIds);
      return { contact, created: false };
    }
  }

  /** Like an import line: what the contact lacks, a name only over one the
   *  channel gave, and the tags added. */
  private async fill(
    accountId: string,
    match: Contact,
    read: WebhookContact,
    tagIds: string[],
  ): Promise<Contact> {
    // Found by the phone, with another e-mail: another person has the number.
    if (read.email && match.email && read.email !== match.email) {
      throw contactPhoneTaken();
    }
    const renamed =
      read.name !== null &&
      read.name !== match.name &&
      match.nameSource === "CHANNEL";
    const updated = await this.contacts.update(
      accountId,
      match.id,
      {
        ...(renamed ? { name: read.name!, nameSource: "USER" as const } : {}),
        ...(read.email && !match.email ? { email: read.email } : {}),
        ...(read.phone && !match.phone ? { phone: read.phone } : {}),
        addTagIds: tagIds,
      },
      WEBHOOK_ORIGIN,
    );
    // Deleted between the read and the write.
    if (!updated) throw contactNotFound();
    return updated;
  }
}
