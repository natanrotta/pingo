import { LoadingIndicator } from "@/shared/components/ui/LoadingIndicator";
import { useInvitation } from "../application/useInvitation";
import { Button, Heading, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useAuth, useSelectAccount } from "@/modules/auth";
import { dismissInvitation } from "../application/invitation";
export function Invitation({ token }: { token: string }) {
  const { user, signOut } = useAuth();
  const select = useSelectAccount();
  const { t } = useTranslation("settings");
  const { info, error, busy, accept } = useInvitation(token, user?.id, select);
  return (
    <Stack maxW="md" mx="auto" p="8" gap="4">
      <Heading>{t("team.invitation")}</Heading>
      <Text>{user?.email}</Text>
      {error ? (
        <Text role="alert">{t("team.failed")}</Text>
      ) : info ? (
        <>
          <Text>
            {info.name} · {t("team." + info.role)}
          </Text>
          <Button loading={busy} onClick={() => void accept()}>
            {t("team.accept")}
          </Button>
        </>
      ) : (
        <LoadingIndicator />
      )}
      <Button variant="outline" onClick={() => void signOut()}>
        {t("team.change")}
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          dismissInvitation();
          window.location.reload();
        }}
      >
        {t("team.cancel")}
      </Button>
    </Stack>
  );
}
