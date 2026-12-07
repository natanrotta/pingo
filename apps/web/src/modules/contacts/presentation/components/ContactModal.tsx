import { useState, type FormEvent } from "react";
import { Button, chakra, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  Contact,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
import { ContactFormFields } from "@/modules/contacts/presentation/components/ContactFormFields";
import { useContactForm } from "@/modules/contacts/presentation/hooks/useContactForm";
import { useDeleteContact } from "@/modules/contacts/presentation/hooks/useContacts";
import { FiPlus, FiTrash2, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";

const FORM_ID = "contact-form";

interface ContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The contact to edit; `null` makes a new one. Mount one modal per
   *  opening (`key`): the form starts from it. */
  contact: Contact | null;
  tags: TagWithCount[];
  /** The tags were read: a tag the form has and they do not was deleted. */
  areTagsLoaded: boolean;
}

/**
 * A contact, new or saved: name, e-mail, phone with its country and tags. It
 * needs an e-mail or a phone. A saved one also says where it came from and
 * when, and can be deleted. A refusal of the API is said beside its field.
 */
export function ContactModal({
  isOpen,
  onClose,
  contact,
  tags,
  areTagsLoaded,
}: ContactModalProps) {
  const { t } = useTranslation("contacts");
  const { showSuccess } = useNotify();
  const form = useContactForm({ contact, tags, areTagsLoaded });
  const [isConfirmingDelete, setConfirmingDelete] = useState(false);
  const deleteContact = useDeleteContact();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // A form in a modal opened from this one (a new tag) is not this form.
    if (event.target !== event.currentTarget) return;
    if ((await form.save()) !== "saved") return;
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

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={onClose}
        title={contact ? t("form.editTitle") : t("form.newTitle")}
        description={t("form.description")}
        size="lg"
        allowOverflow
        primaryActionLabel={contact ? t("form.save") : t("form.create")}
        primaryActionIcon={contact ? undefined : <FiPlus aria-hidden />}
        primaryActionFormId={FORM_ID}
        isPrimaryLoading={form.isSaving}
        isPrimaryDisabled={!form.hasChanges}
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
        <chakra.form
          id={FORM_ID}
          onSubmit={(event) => void handleSubmit(event)}
          noValidate
          data-cy="contact-form"
        >
          <ContactFormFields
            form={form}
            contact={contact}
            tags={tags}
            autoFocus={!contact}
          />
        </chakra.form>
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
