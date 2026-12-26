import { useId, useState } from "react";
import { Box, Flex, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FEATURE_CATALOG,
  normalizeSeatFeatures,
  type AccountSeatDTO,
} from "@pingo/shared-types";
import { SwitchRow } from "@/shared/components/forms/SwitchRow";
import { FormField } from "@/shared/components/forms/FormField";
import { AppModal } from "@/shared/components/ui/AppModal";
import type { Invite, Team } from "../domain/team";

interface Props {
  account: AccountSeatDTO;
  member?: Team["members"][number];
  busy: boolean;
  close: () => void;
  submit: (invite: Invite) => void;
}

export function TeamAccessModal({
  account,
  member,
  busy,
  close,
  submit,
}: Props) {
  const { t } = useTranslation("settings");
  const id = useId();
  const [email, setEmail] = useState(member?.user.email ?? "");
  const [admin, setAdmin] = useState(member?.role === "ADMIN");
  const [selected, setSelected] = useState(
    () => member?.features.map((f) => f.key) ?? [],
  );
  const available = normalizeSeatFeatures(account.features);
  const features = normalizeSeatFeatures(
    available.filter((k) => selected.includes(k)),
  );
  return (
    <AppModal
      isOpen
      onClose={close}
      size="lg"
      maxW="680px"
      title={t(member ? "team.editTitle" : "team.inviteTitle")}
      primaryActionLabel={t(member ? "team.save" : "team.send")}
      primaryActionFormId={id}
      isLocked={busy}
      isPrimaryLoading={busy}
      isPrimaryDisabled={!email.trim()}
    >
      <Stack asChild gap="4">
        <form
          id={id}
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy)
              submit({
                email: email.trim(),
                role: admin ? "ADMIN" : "USER",
                features: admin ? [] : features,
              });
          }}
        >
          <FormField
            label={t("profile.email")}
            type="email"
            autoComplete="email"
            readOnly={!!member}
            required
            value={email}
            onChange={setEmail}
          />
          {account.owner && (
            <Box bg="bg.canvas" borderRadius="lg" p="3">
              <SwitchRow
                isFlush
                label={t("team.ADMIN")}
                hint={t("team.fullAccess")}
                checked={admin}
                onChange={setAdmin}
              />
            </Box>
          )}
          <Stack gap="2">
            <Flex justify="space-between" textStyle="label">
              <Text>{t("team.modules")}</Text>
              <Text color="text.muted">
                {admin ? available.length : features.length} /{" "}
                {available.length}
              </Text>
            </Flex>
            <SimpleGrid columns={{ base: 1, md: 2 }} columnGap="5">
              {available.map((key) => {
                const { parent } = FEATURE_CATALOG[key];
                const blocked = parent && !admin && !features.includes(parent);
                const label = t(`features.${key}`);
                return (
                  <Box
                    key={key}
                    minH="44px"
                    py="1"
                    borderTopWidth="1px"
                    borderColor="border.subtle"
                    display="grid"
                    alignItems="center"
                  >
                    <SwitchRow
                      isFlush
                      size="sm"
                      label={label}
                      hint={
                        blocked
                          ? t("team.requires", {
                              module: t(`features.${parent}`),
                            })
                          : undefined
                      }
                      isDisabled={admin || !!blocked}
                      checked={admin || features.includes(key)}
                      onChange={(checked) =>
                        setSelected(
                          normalizeSeatFeatures(
                            checked
                              ? [...features, key]
                              : features.filter((k) => k !== key),
                          ),
                        )
                      }
                    />
                  </Box>
                );
              })}
            </SimpleGrid>
          </Stack>
        </form>
      </Stack>
    </AppModal>
  );
}
