import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  type CustomFieldTemplate,
  FIELD_TYPE_ICONS,
} from "@/modules/custom-fields";
import {
  findCustomField,
  isCustomTarget,
  type WebhookTarget,
} from "@/modules/pipeline/presentation/utils/webhookFields";
import { WEBHOOK_FIELD_ICONS } from "@/modules/pipeline/presentation/utils/webhookDisplay";
import { FiType } from "@/shared/components/icons";
import { GlyphTile } from "./WebhookParts";

interface WebhookFieldLabelProps {
  target: WebhookTarget;
  /** Undefined while they load. */
  templates: readonly CustomFieldTemplate[] | undefined;
  /** Leaves out whose the field is: a list that says it above. */
  isPlain?: boolean;
}

/** The field a line fills: its glyph, its name and, of a custom one, whose it
 *  is and its model. */
export function WebhookFieldLabel({
  target,
  templates,
  isPlain = false,
}: WebhookFieldLabelProps) {
  const { t } = useTranslation("pipeline");
  const found = isCustomTarget(target)
    ? findCustomField(templates, target)
    : undefined;
  const icon = !isCustomTarget(target)
    ? WEBHOOK_FIELD_ICONS[target.field]
    : found
      ? FIELD_TYPE_ICONS[found.field.type]
      : FiType;
  const name = !isCustomTarget(target)
    ? t(`webhooks.fields.${target.field}`)
    : found
      ? found.field.label
      : t(templates ? "webhooks.fields.gone" : "webhooks.fields.custom");
  return (
    <Flex align="center" gap="2" minW={0}>
      <GlyphTile icon={icon} isMuted={isCustomTarget(target) && !found} />
      <Text
        flexShrink={found && !isPlain ? 1 : undefined}
        fontSize="sm"
        fontWeight="medium"
        color="text.primary"
        truncate
      >
        {name}
      </Text>
      {isCustomTarget(target) && found && !isPlain ? (
        <Text fontSize="xs" color="text.muted" truncate minW={0}>
          {t(`webhooks.records.${target.kind}`)} · {found.template.name}
        </Text>
      ) : null}
    </Flex>
  );
}
