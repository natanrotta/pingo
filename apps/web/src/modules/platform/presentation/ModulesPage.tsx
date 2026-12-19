import { useTranslation } from "react-i18next";
import { Button, Stack, Flex, Text, Input, Heading } from "@chakra-ui/react";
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
          <Input
            required
            placeholder={t("modules.id")}
            aria-label={t("modules.id")}
            value={id}
            disabled={busy}
            onChange={(e) => {
              reset();
              setAccount(undefined);
              setId(e.target.value);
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
              <label key={key}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={keys.includes(key)}
                  onChange={(e) => {
                    reset();
                    setKeys(
                      e.target.checked
                        ? [...keys, key]
                        : keys.filter((k) => k !== key),
                    );
                  }}
                />{" "}
                {t(`features.${key}`)}
              </label>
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
              {!keys.length && <Text role="alert">{t("modules.empty")}</Text>}
              {review.removed.length > 0 && (
                <label>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />{" "}
                  {t("modules.confirm")}
                </label>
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
