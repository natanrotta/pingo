import type { PipelineWebhookField } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  FiMail,
  FiSmartphone,
  FiUser,
  type IconType,
} from "@/shared/components/icons";

/** The glyph of each contact field a JSON key can fill. */
export const WEBHOOK_FIELD_ICONS: Record<PipelineWebhookField, IconType> = {
  name: FiUser,
  phone: FiSmartphone,
  email: FiMail,
};

/** The dotted ground of the flow strip and of the detail's three steps. */
export const DOTTED_GROUND = {
  bg: "bg.subtle",
  bgImage: "radial-gradient({colors.border.default} 1px, transparent 1px)",
  bgSize: "10px 10px",
} as const;
