import { Box, chakra, Flex, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  Contact,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
import { ContactAvatarPicker } from "@/modules/contacts/presentation/components/ContactAvatarPicker";
import { PhoneInput } from "@/modules/contacts/presentation/components/PhoneInput";
import { TagSelect } from "@/modules/contacts/presentation/components/TagSelect";
import type { ContactFormState } from "@/modules/contacts/presentation/hooks/useContactForm";
import type { ContactField } from "@/modules/contacts/presentation/utils/contactForm";
import { FormField } from "@/shared/components/forms/FormField";
import { FiMail } from "@/shared/components/icons";
import { formatDateTime } from "@/shared/utils/date";

interface ContactFormFieldsProps {
  form: ContactFormState;
  /** The saved contact: its facts go on the line under the fields. */
  contact: Contact | null;
  tags: TagWithCount[];
  autoFocus?: boolean;
}

/** The fields of a contact (name; phone and e-mail side by side; tags) and,
 *  for a saved one, where it came from and when. */
export function ContactFormFields({
  form,
  contact,
  tags,
  autoFocus = false,
}: ContactFormFieldsProps) {
  const { t } = useTranslation("contacts");
  const {
    formData,
    errors,
    formError,
    change,
    changePhone,
    changeTags,
    changeAvatar,
  } = form;
  const errorText = (field: ContactField) =>
    errors[field] ? t(errors[field]) : undefined;

  const nameField = (
    <FormField
      label={t("form.name")}
      placeholder={t("form.namePlaceholder")}
      required
      value={formData.name}
      onChange={(value) => change("name", value)}
      error={errorText("name")}
      autoComplete="off"
      maxLength={120}
      autoFocus={autoFocus}
    />
  );

  return (
    <Stack gap="4">
      {formError ? (
        <Text fontSize="sm" color="status.error.fg" role="alert">
          {t(formError)}
        </Text>
      ) : null}
      {contact ? (
        <Flex gap="4" align="flex-start">
          <ContactAvatarPicker
            name={formData.name || contact.name}
            avatarRef={formData.avatarRef}
            onChange={changeAvatar}
          />
          <Box flex="1" minW={0}>
            {nameField}
          </Box>
        </Flex>
      ) : (
        nameField
      )}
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
      <TagSelect tags={tags} value={formData.tagIds} onChange={changeTags} />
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
