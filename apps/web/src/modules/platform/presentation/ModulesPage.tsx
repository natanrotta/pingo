import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { FormField } from "@/shared/components/forms/FormField";
import { FieldError } from "@/shared/components/forms/FieldError";
import { useTranslation } from "react-i18next";
import { Button, Stack, Flex, Text, Heading } from "@chakra-ui/react";
import { PLATFORM_FEATURES } from "@pingo/shared-types";
import { useModules } from "../application/useModules";
export default function ModulesPage() {
  const { t } = useTranslation("settings");
  const {
    id,
    setId,
    account,
    setAccount,
    keys,
    setKeys,
    review,
    confirmed,
    setConfirmed,
    busy,
    run,
    reset,
    load,
    save,
    preview,
  } = useModules();
  return (
    <Stack maxW="760px" mx="auto" overflow="auto" p="6" gap="5">
      <Heading>{t("modules.title")}</Heading>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(load);
        }}
      >
        <Flex gap="2">
          <FormField
            flex="1"
            required
            placeholder={t("modules.id")}
            aria-label={t("modules.id")}
            value={id}
            disabled={busy}
            onChange={(value) => {
              reset();
              setAccount(undefined);
              setId(value);
            }}
          />
          <Button type="submit" disabled={busy}>
            {t("modules.lookup")}
          </Button>
        </Flex>
      </form>
      {account && (
        <>
          <Heading size="md">
            {account.name} · v{account.version}
          </Heading>
          {account.rollbackKeys && (
            <Stack gap="1">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  reset();
                  setKeys(account.rollbackKeys ?? []);
                }}
              >
                {t("modules.rollback")}
              </Button>
              <Text fontSize="sm">{t("modules.rollbackHelp")}</Text>
            </Stack>
          )}
          <Flex wrap="wrap" gap="4">
            {PLATFORM_FEATURES.map((key) => (
              <CheckboxField
                key={key}
                label={t(`features.${key}`)}
                disabled={busy}
                checked={keys.includes(key)}
                onChange={(checked) => {
                  reset();
                  setKeys(
                    checked ? [...keys, key] : keys.filter((k) => k !== key),
                  );
                }}
              />
            ))}
          </Flex>
          <Button
            disabled={busy}
            onClick={() => void run(() => preview(t("modules.changed")))}
          >
            {t("modules.preview")}
          </Button>
          {review && (
            <>
              <Text>
                {t("modules.added")} ·{" "}
                {review.added.map((key) => t(`features.${key}`)).join(", ") ||
                  "—"}
              </Text>
              <Text>
                {t("modules.removed")} ·{" "}
                {review.removed.map((key) => t(`features.${key}`)).join(", ") ||
                  "—"}
              </Text>
              <Text>
                {t("modules.inactive")} ·{" "}
                {review.inactive
                  .map((key) => t(`features.${key}`))
                  .join(", ") || "—"}
              </Text>
              <Text>
                {t("modules.impact", {
                  members: review.affectedMembers,
                  invites: review.affectedInvitations,
                })}
              </Text>
              {!keys.length && (
                <FieldError fontSize="sm">{t("modules.empty")}</FieldError>
              )}
              {review.removed.length > 0 && (
                <CheckboxField
                  label={t("modules.confirm")}
                  checked={confirmed}
                  onChange={setConfirmed}
                />
              )}
              <Button
                disabled={
                  busy ||
                  (!review.removed.length && !review.added.length) ||
                  (review.removed.length > 0 && !confirmed)
                }
                onClick={() => void run(save)}
              >
                {t("modules.save")}
              </Button>
            </>
          )}
        </>
      )}
    </Stack>
  );
}
