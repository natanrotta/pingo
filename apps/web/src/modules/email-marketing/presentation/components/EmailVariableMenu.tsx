import { memo } from "react";
import { Button } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_VARIABLES } from "@pingo/shared-types";
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "@/components/ui/menu";
import { FiTag } from "@/shared/components/icons";
import {
  variableKey,
  variableToken,
} from "@/modules/email-marketing/presentation/utils/emailVariables";

interface EmailVariableMenuProps {
  /** Where it goes: "Inserir variável no assunto". */
  label: string;
  onInsert: (token: string) => void;
  dataCy: string;
}

/** The contact's data that can go in a template. The names carry a fallback
 *  to edit; an e-mail always exists and a phone is blank without one. */
export const EmailVariableMenu = memo(function EmailVariableMenu({
  label,
  onInsert,
  dataCy,
}: EmailVariableMenuProps) {
  const { t } = useTranslation("emailMarketing");
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Button size="xs" variant="ghost" aria-label={label} data-cy={dataCy}>
          <FiTag />
          {t("variables.insert")}
        </Button>
      </MenuTrigger>
      <MenuContent>
        {EMAIL_VARIABLES.map((variable) => (
          <MenuItem
            key={variable}
            value={variable}
            onClick={() =>
              onInsert(variableToken(variable, t("variables.fallbackWord")))
            }
          >
            {t(`variables.names.${variableKey(variable)}`)}
          </MenuItem>
        ))}
      </MenuContent>
    </MenuRoot>
  );
});
