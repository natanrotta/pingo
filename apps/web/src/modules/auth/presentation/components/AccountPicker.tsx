import { Stack, Button, Heading } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../context/useAuth";
import { useSelectAccount } from "../context/useSelectAccount";
export function AccountPicker() {
  const { user, signOut } = useAuth();
  const { t } = useTranslation("common");
  const select = useSelectAccount();
  return (
    <Stack maxW="md" mx="auto" p="8" gap="4">
      <Heading>{t("layout.account")}</Heading>
      {user?.accounts?.map((a) => (
        <Button key={a.id} onClick={() => void select(a.id)}>
          {a.name}
        </Button>
      ))}
      <Button variant="ghost" onClick={() => void signOut()}>
        {t("actions.signOut")}
      </Button>
    </Stack>
  );
}
