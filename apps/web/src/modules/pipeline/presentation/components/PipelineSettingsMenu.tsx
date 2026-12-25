import { memo } from "react";
import { Flex, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MenuContent,
  MenuItem,
  MenuItemGroup,
  MenuRoot,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  FiClock,
  FiColumns,
  FiSettings,
  FiWebhook,
  type IconType,
} from "@/shared/components/icons";

interface PipelineSettingsMenuProps {
  onEditStages: () => void;
  onOpenWebhooks: () => void;
  /** Only for an ADMIN, the only one who changes it. */
  onEditStalled?: () => void;
}

/** The gear at the end of the board's toolbar: what is set up for this
 *  origin, its stages, its inbound webhooks and when a deal is stalled. */
export const PipelineSettingsMenu = memo(function PipelineSettingsMenu({
  onEditStages,
  onOpenWebhooks,
  onEditStalled,
}: PipelineSettingsMenuProps) {
  const { t } = useTranslation("pipeline");
  return (
    <MenuRoot positioning={{ placement: "bottom-end" }}>
      <MenuTrigger asChild>
        <IconButton
          aria-label={t("settings.label")}
          variant="outline"
          size="sm"
          h="9"
          w="9"
          borderRadius="lg"
          bg="bg.surface"
          data-cy="pipeline-settings"
        >
          <FiSettings />
        </IconButton>
      </MenuTrigger>
      <MenuContent w="280px">
        <MenuItemGroup title={t("settings.title")}>
          <SettingsItem
            value="stages"
            icon={FiColumns}
            title={t("settings.stages")}
            hint={t("settings.stagesHint")}
            onSelect={onEditStages}
            dataCy="pipeline-settings-stages"
          />
          <SettingsItem
            value="webhooks"
            icon={FiWebhook}
            title={t("settings.webhooks")}
            hint={t("settings.webhooksHint")}
            onSelect={onOpenWebhooks}
            dataCy="pipeline-settings-webhooks"
          />
          {onEditStalled ? (
            <SettingsItem
              value="stalled"
              icon={FiClock}
              title={t("settings.stalled")}
              hint={t("settings.stalledHint")}
              onSelect={onEditStalled}
              dataCy="pipeline-settings-stalled"
            />
          ) : null}
        </MenuItemGroup>
      </MenuContent>
    </MenuRoot>
  );
});

interface SettingsItemProps {
  value: string;
  icon: IconType;
  title: string;
  hint: string;
  onSelect: () => void;
  dataCy: string;
}

function SettingsItem({
  value,
  icon: ItemIcon,
  title,
  hint,
  onSelect,
  dataCy,
}: SettingsItemProps) {
  return (
    <MenuItem value={value} onClick={onSelect} gap="3" py="2" data-cy={dataCy}>
      <Flex
        aria-hidden
        align="center"
        justify="center"
        boxSize="8"
        flexShrink={0}
        borderRadius="lg"
        borderWidth="1px"
        borderColor="border.subtle"
        bg="bg.muted"
        color="text.secondary"
      >
        <Icon boxSize="4">
          <ItemIcon />
        </Icon>
      </Flex>
      <Stack gap="0" minW={0}>
        <Text fontSize="sm" fontWeight="medium" color="text.primary" truncate>
          {title}
        </Text>
        <Text fontSize="xs" color="text.muted" truncate>
          {hint}
        </Text>
      </Stack>
    </MenuItem>
  );
}
