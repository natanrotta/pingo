import { useTranslation } from "react-i18next";
import {
  ACCOUNT_EVENT_KINDS,
  type AccountEventKind,
  type PlatformFeature,
} from "@pingo/shared-types";
import { useFeature } from "@/core/access/FeatureContext";
import { FiFilter } from "@/shared/components/icons";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";

/** The access each kind needs, as the API filters them. */
const KIND_FEATURE: Record<AccountEventKind, PlatformFeature> = {
  contact: "CONTACTS",
  deal: "PIPELINE",
  chat: "INBOX",
  agent: "AI_ACTIONS",
};

const ALL = "all";

interface ActivityKindFilterProps {
  /** `null` shows every kind. */
  kind: AccountEventKind | null;
  onChange: (kind: AccountEventKind | null) => void;
}

/** What a contact's history shows: one kind of line, of the ones the reader
 *  may see. Drawn inside a modal. */
export function ActivityKindFilter({
  kind,
  onChange,
}: ActivityKindFilterProps) {
  const { t } = useTranslation("activity");
  const can: Record<AccountEventKind, boolean> = {
    contact: useFeature(KIND_FEATURE.contact),
    deal: useFeature(KIND_FEATURE.deal),
    chat: useFeature(KIND_FEATURE.chat),
    agent: useFeature(KIND_FEATURE.agent),
  };
  return (
    <FilterMenu<AccountEventKind | typeof ALL>
      label={t("filter.label")}
      icon={FiFilter}
      value={kind ?? ALL}
      allValue={ALL}
      options={[
        { value: ALL, label: t("filter.all") },
        ...ACCOUNT_EVENT_KINDS.filter((option) => can[option]).map(
          (option) => ({ value: option, label: t(`filter.${option}`) }),
        ),
      ]}
      onChange={(value) => onChange(value === ALL ? null : value)}
      dataCy="activity-kind-filter"
      portalled={false}
    />
  );
}
