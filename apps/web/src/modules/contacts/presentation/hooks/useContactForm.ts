import { useCallback, useMemo, useState } from "react";
import type {
  Contact,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
import {
  useCreateContact,
  useUpdateContact,
} from "@/modules/contacts/application/query/useContacts";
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
import type { TypedPhone } from "@/shared/utils/phoneInput";
import type { NewRecordCustomFields } from "@/modules/custom-fields";
import { useFormState } from "@/shared/hooks/useFormState";
import { useNotify } from "@/shared/hooks/useNotify";

interface UseContactFormOptions {
  initialSearch?: string;
  onCreated?: (contact: Contact) => void;
  /** The contact to edit; `null` makes a new one. The form starts from it:
   *  mount one per contact (`key`). */
  contact: Contact | null;
  tags: TagWithCount[];
  /** The tags were read: a tag the form has and they do not was deleted. */
  areTagsLoaded: boolean;
}

/** What saving answered: kept, nothing to keep, or refused (said by the form). */
export type ContactSaveResult = "saved" | "unchanged" | "invalid";

/**
 * The state of a contact's form: its values, what is wrong beside each field,
 * whether anything changed, and the save, which checks first and places a
 * refusal of the API beside its field (any other in a toast).
 */
export function useContactForm({
  initialSearch,
  onCreated,
  contact,
  tags,
  areTagsLoaded,
}: UseContactFormOptions) {
  const { showError } = useNotify();
  const initial = useMemo(
    () => (contact ? contactFormOf(contact) : emptyContactForm(initialSearch)),
    [contact, initialSearch],
  );
  const form = useFormState<ContactFormValues>(initial);
  const { formData, setField, setError, clearError, errors } = form;
  const [formError, setFormError] = useState<string | null>(null);

  const createContact = useCreateContact();
  const updateContact = useUpdateContact();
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
  const changeAvatar = useCallback(
    (avatarRef: string) => setField("avatarRef", avatarRef),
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

  /** Says what is wrong beside each field; `true` when nothing is. */
  const check = (): boolean => {
    const found = validateContactForm(formData);
    for (const field of ["name", "email", "phone"] as const) {
      const key = found[field];
      if (key) setError(field, key);
      else clearError(field);
    }
    setFormError(found.form ?? null);
    return Object.keys(found).length === 0;
  };

  /** Checks the form, then creates (with its custom fields) or updates the
   *  contact. */
  const save = async (
    customFields?: NewRecordCustomFields,
  ): Promise<ContactSaveResult> => {
    if (!check()) return "invalid";
    try {
      if (!contact) {
        const created = await createContact.mutateAsync({
          ...toCreateInput(values),
          ...(customFields ? { customFields } : {}),
        });
        onCreated?.(created);
      } else if (changes && Object.keys(changes).length > 0) {
        await updateContact.mutateAsync({ id: contact.id, input: changes });
      } else {
        return "unchanged";
      }
      return "saved";
    } catch (error) {
      failed(error);
      return "invalid";
    }
  };

  return {
    formData,
    errors,
    formError,
    hasChanges,
    isSaving,
    change,
    changePhone,
    changeTags,
    changeAvatar,
    check,
    save,
  };
}

export type ContactFormState = ReturnType<typeof useContactForm>;
