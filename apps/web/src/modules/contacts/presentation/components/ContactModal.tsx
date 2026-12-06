import { useCallback, useMemo, useState, type FormEvent } from "react";
import {
  Button,
  chakra,
  Flex,
  Icon,
  SimpleGrid,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  Contact,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
import { PhoneInput } from "@/modules/contacts/presentation/components/PhoneInput";
import { TagSelect } from "@/modules/contacts/presentation/components/TagSelect";
import {
  useCreateContact,
  useDeleteContact,
  useUpdateContact,
} from "@/modules/contacts/presentation/hooks/useContacts";
import {
  contactErrorOf,
  contactFormOf,
  emptyContactForm,
  toCreateInput,
  toUpdateInput,
  validateContactForm,
  type ContactField,
  type ContactFormValues,
} from "@/modules/contacts/presentation/utils/contactForm";
import type { TypedPhone } from "@/modules/contacts/presentation/utils/phoneInput";
import { FormField } from "@/shared/components/forms/FormField";
import { FiMail, FiPlus, FiTrash2, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useFormState } from "@/shared/hooks/useFormState";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";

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
  const { showSuccess, showError } = useNotify();
  const initial = useMemo(
    () => (contact ? contactFormOf(contact) : emptyContactForm()),
    [contact],
  );
  const form = useFormState<ContactFormValues>(initial);
  const { formData, setField, setError, clearError, errors } = form;
  const [formError, setFormError] = useState<string | null>(null);
  const [isConfirmingDelete, setConfirmingDelete] = useState(false);

  const createContact = useCreateContact();
  const updateContact = useUpdateContact();
  const deleteContact = useDeleteContact();
  const isSaving = createContact.isPending || updateContact.isPending;

  // A tag deleted meanwhile (in the tags drawer) is not sent. Nothing is
  // dropped while the tags are not there to compare with.
  const values = useMemo(() => {
    if (!areTagsLoaded) return formData;
    const known = new Set(tags.map(({ id }) => id));
    return {
      ...formData,
      tagIds: formData.tagIds.filter((id) => known.has(id)),
    };
  }, [areTagsLoaded, formData, tags]);
  const changes = useMemo(
    () => (contact ? toUpdateInput(initial, values) : null),
    [contact, initial, values],
  );
  const hasChanges = changes === null || Object.keys(changes).length > 0;

  const change = useCallback(
    (field: ContactField, value: string) => {
      setField(field, value);
      clearError(field);
      if (field !== "name") setFormError(null);
    },
    [setField, clearError],
  );
  const changePhone = useCallback(
    ({ country, number }: TypedPhone) => {
      setField("country", country);
      change("phone", number);
    },
    [setField, change],
  );
  const changeTags = useCallback(
    (tagIds: string[]) => setField("tagIds", tagIds),
    [setField],
  );

  const failed = useCallback(
    (error: unknown) => {
      const placed = contactErrorOf(error);
      if (!placed) return showError(error);
      if (placed.field === "form") setFormError(placed.key);
      else setError(placed.field, placed.key);
    },
    [setError, showError],
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    // A form in a modal opened from this one (a new tag) is not this form.
    if (event.target !== event.currentTarget) return;
    const found = validateContactForm(formData);
    for (const field of ["name", "email", "phone"] as const) {
      const key = found[field];
      if (key) setError(field, key);
      else clearError(field);
    }
    setFormError(found.form ?? null);
    if (Object.keys(found).length > 0) return;

    if (!contact) {
      createContact.mutate(toCreateInput(values), {
        onSuccess: () => {
          showSuccess(t("form.created"));
          onClose();
        },
        onError: failed,
      });
    } else if (changes && Object.keys(changes).length > 0) {
      updateContact.mutate(
        { id: contact.id, input: changes },
        {
          onSuccess: () => {
            showSuccess(t("form.saved"));
            onClose();
          },
          onError: failed,
        },
      );
    }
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

  const errorText = (field: ContactField) =>
    errors[field] ? t(errors[field]) : undefined;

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
        isPrimaryLoading={isSaving}
        isPrimaryDisabled={!hasChanges}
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
          onSubmit={handleSubmit}
          noValidate
          data-cy="contact-form"
        >
          <Stack gap="4">
            {formError ? (
              <Text fontSize="sm" color="status.error.fg" role="alert">
                {t(formError)}
              </Text>
            ) : null}
            <FormField
              label={t("form.name")}
              placeholder={t("form.namePlaceholder")}
              required
              value={formData.name}
              onChange={(value) => change("name", value)}
              error={errorText("name")}
              autoComplete="off"
              maxLength={120}
              autoFocus={!contact}
            />
            <SimpleGrid columns={{ base: 1, md: 2 }} gap="4">
              <PhoneInput
                label={t("form.phone")}
                country={formData.country}
                number={formData.phone}
                onChange={changePhone}
                error={errorText("phone")}
              />
              <FormField
                label={t("form.email")}
                placeholder={t("form.emailPlaceholder")}
                type="email"
                inputMode="email"
                value={formData.email}
                onChange={(value) => change("email", value)}
                error={errorText("email")}
                autoComplete="off"
                maxLength={254}
                startElement={<FiMail aria-hidden />}
              />
            </SimpleGrid>
            <TagSelect
              tags={tags}
              value={formData.tagIds}
              onChange={changeTags}
            />
            {contact ? (
              <Flex
                data-cy="contact-details"
                columnGap="4"
                rowGap="1"
                wrap="wrap"
                pt="3"
                borderTopWidth="1px"
                borderColor="border.subtle"
                fontSize="xs"
                color="text.muted"
              >
                {contact.instagramUsername ? (
                  <Detail
                    label={t("form.instagram")}
                    value={`@${contact.instagramUsername}`}
                  />
                ) : null}
                <Detail
                  label={t("form.source")}
                  value={t(`source.${contact.source}`, {
                    defaultValue: contact.source,
                  })}
                />
                <Detail
                  label={t("form.createdAt")}
                  value={formatDateTime(contact.createdAt)}
                />
                <Detail
                  label={t("form.updatedAt")}
                  value={formatDateTime(contact.updatedAt)}
                />
              </Flex>
            ) : null}
          </Stack>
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

/** One read-only fact of a saved contact, on the line under the form. */
function Detail({ label, value }: { label: string; value: string }) {
  return (
    <Text as="span">
      {label}:{" "}
      <chakra.span color="text.secondary" fontWeight="500">
        {value}
      </chakra.span>
    </Text>
  );
}
