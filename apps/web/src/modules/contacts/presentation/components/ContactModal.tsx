import { useFeature } from "@/core/access/FeatureContext";
import { useState, type FormEvent, type ReactNode } from "react";
import { Box, Button, chakra, Icon, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  Contact,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
import { ContactDealsTab } from "@/modules/contacts/presentation/components/ContactDealsTab";
import { ContactEmailsTab } from "@/modules/contacts/presentation/components/ContactEmailsTab";
import { ContactHistoryTab } from "@/modules/contacts/presentation/components/ContactHistoryTab";
import { ContactFormFields } from "@/modules/contacts/presentation/components/ContactFormFields";
import { useContactForm } from "@/modules/contacts/presentation/hooks/useContactForm";
import { useDeleteContact } from "@/modules/contacts/application/query/useContacts";
import {
  NewRecordFields,
  RecordFieldsPanel,
  useNewRecordFields,
  useRecordFieldsForm,
} from "@/modules/custom-fields";
import { FiPlus, FiTrash2, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { useNotify } from "@/shared/hooks/useNotify";

const FORM_ID = "contact-form";

/** A tab of the caller's after the contact's own (the chat's "Conversa"). */
export interface ContactModalExtraTab {
  value: string;
  label: string;
  content: ReactNode;
}

interface ContactModalProps {
  initialSearch?: string;
  onCreated?: (contact: Contact) => void;
  isOpen: boolean;
  onClose: () => void;
  /** The contact to edit; `null` makes a new one. Mount one modal per
   *  opening (`key`): the form starts from it. */
  contact: Contact | null;
  tags: TagWithCount[];
  /** The tags were read: a tag the form has and they do not was deleted. */
  areTagsLoaded: boolean;
  /** In place of "Editar contato" (the chat's "Contato do chat"). */
  title?: string;
  /** More tabs of a saved contact, after its own. */
  extraTabs?: ContactModalExtraTab[];
}

/**
 * A contact, new or saved: name, e-mail, phone with its country, tags and
 * custom fields. It needs an e-mail or a phone. A saved one also says where it came from and
 * when, its deals in every origin, the e-mails it was sent and what happened to it (a tab each), and
 * can be deleted.
 * A refusal of the API is said beside its field.
 */
export function ContactModal({
  initialSearch,
  onCreated,
  isOpen,
  onClose,
  contact,
  tags,
  areTagsLoaded,
  title,
  extraTabs = [],
}: ContactModalProps) {
  const { t } = useTranslation("contacts");
  const { showSuccess } = useNotify();
  const canReadDeals = useFeature("PIPELINE");
  const hasContacts = useFeature("CONTACTS");
  const hasEmails = useFeature("EMAIL_MARKETING");
  const canReadEmails = hasContacts && hasEmails;
  const form = useContactForm({
    contact,
    tags,
    areTagsLoaded,
    initialSearch,
    onCreated,
  });
  const newFields = useNewRecordFields("contact", contact === null);
  const savedFields = useRecordFieldsForm("contact", contact?.id ?? null);
  const isSaving = form.isSaving || savedFields.isSaving;
  const [isConfirmingDelete, setConfirmingDelete] = useState(false);
  const [tab, setTab] = useState("contact");
  const [now] = useState(() => Date.now());
  const deleteContact = useDeleteContact();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // A form in a modal opened from this one (a new tag) is not this form.
    if (event.target !== event.currentTarget || isSaving) return;
    if (contact) {
      if (form.hasChanges && (await form.save()) === "invalid")
        return setTab("contact");
      if ((await savedFields.save()) === "invalid") return setTab("fields");
    } else {
      const customFields = newFields.read();
      if (customFields === "invalid") {
        // Both say what is missing at once.
        form.check();
        return;
      }
      if ((await form.save(customFields)) !== "saved") return;
    }
    showSuccess(t(contact ? "form.saved" : "form.created"));
    onClose();
  };

  const handleDelete = () => {
    if (!contact) return;
    deleteContact.mutate(contact.id, {
      onSuccess: () => {
        showSuccess(t("form.deleted"));
        onClose();
      },
      onSettled: () => setConfirmingDelete(false),
    });
  };

  const fields = (
    <chakra.form
      id={FORM_ID}
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      data-cy="contact-form"
    >
      <Stack gap="5">
        <ContactFormFields
          form={form}
          contact={contact}
          tags={tags}
          autoFocus={!contact}
        />
        {contact ? null : <NewRecordFields form={newFields} />}
      </Stack>
    </chakra.form>
  );

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={onClose}
        title={title ?? (contact ? t("form.editTitle") : t("form.newTitle"))}
        description={t("form.description")}
        size="lg"
        maxW="min(48rem, calc(100vw - 24px))"
        // The tags' list hangs past a short form; custom fields scroll.
        allowOverflow={
          contact ? tab !== "fields" : newFields.templates.length === 0
        }
        isBodyFlush={contact !== null}
        isTabbed={contact !== null}
        primaryActionLabel={contact ? t("form.save") : t("form.create")}
        primaryActionIcon={contact ? undefined : <FiPlus aria-hidden />}
        primaryActionFormId={FORM_ID}
        isPrimaryLoading={isSaving}
        isLocked={isSaving}
        isPrimaryDisabled={
          contact
            ? !form.hasChanges && !savedFields.hasChanges
            : !newFields.isReady
        }
        cancelActionIcon={<FiX aria-hidden />}
        footerLeft={
          contact ? (
            <Button
              variant={"dangerOutline" as "outline"}
              onClick={() => setConfirmingDelete(true)}
              data-cy="contact-delete"
            >
              <Icon boxSize={3.5} aria-hidden>
                <FiTrash2 />
              </Icon>
              {t("actions.delete")}
            </Button>
          ) : undefined
        }
      >
        {contact ? (
          <PageTabs
            items={[
              { value: "contact", label: t("form.tabs.contact") },
              {
                value: "fields",
                label: t("form.tabs.fields"),
                hasAlert: savedFields.isMissing,
                alertLabel: t("form.tabs.fieldsMissing"),
              },
              ...(canReadDeals
                ? [{ value: "deals" as const, label: t("form.tabs.deals") }]
                : []),
              ...(canReadEmails
                ? [{ value: "emails" as const, label: t("form.tabs.emails") }]
                : []),
              { value: "history", label: t("form.tabs.history") },
              ...extraTabs.map(({ value, label }) => ({ value, label })),
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel={t("form.tabs.label")}
          >
            <Box p="6">
              {/* The form stays mounted under the deals: the footer's save
                  submits it from either tab. */}
              <Box hidden={tab !== "contact"}>{fields}</Box>
              {tab === "fields" ? (
                <RecordFieldsPanel form={savedFields} />
              ) : null}
              {canReadDeals && tab === "deals" ? (
                <ContactDealsTab contactId={contact.id} now={now} />
              ) : null}
              {canReadEmails && tab === "emails" ? (
                <ContactEmailsTab contactId={contact.id} />
              ) : null}
              {tab === "history" ? (
                <ContactHistoryTab contactId={contact.id} />
              ) : null}
              {extraTabs.map((extra) =>
                tab === extra.value ? (
                  <Box key={extra.value}>{extra.content}</Box>
                ) : null,
              )}
            </Box>
          </PageTabs>
        ) : (
          fields
        )}
      </AppModal>
      <ConfirmDialog
        isOpen={isConfirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
        isLoading={deleteContact.isPending}
        title={t("delete.title", { name: contact?.name ?? "" })}
        description={t("delete.description")}
        confirmLabel={t("actions.delete")}
      />
    </>
  );
}
