import { useState } from "react";
import { Button, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_CUSTOM_TEMPLATES_PER_RECORD } from "@pingo/shared-types";
import type { RecordKind } from "@/modules/custom-fields/domain/entities/CustomField";
import { LinkTemplateModal } from "@/modules/custom-fields/presentation/components/LinkTemplateModal";
import { FiLink } from "@/shared/components/icons";

interface LinkTemplateButtonProps {
  kind: RecordKind;
  /** Not offered again. */
  linkedIds: string[];
  /** `false` when one was refused: the modal stays, with what is left. */
  onLink: (templateIds: string[]) => void | Promise<boolean>;
  isLoading?: boolean;
}

/** "Vincular modelo", off once the record has as many as it can. */
export function LinkTemplateButton({
  kind,
  linkedIds,
  onLink,
  isLoading = false,
}: LinkTemplateButtonProps) {
  const { t } = useTranslation("customFields");
  // The number mounts a fresh modal each time.
  const [opening, setOpening] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const isFull = linkedIds.length >= MAX_CUSTOM_TEMPLATES_PER_RECORD;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={linkedIds.length ? "ghost" : "outline"}
        flexShrink={0}
        disabled={isFull}
        title={
          isFull
            ? t("record.full", { count: MAX_CUSTOM_TEMPLATES_PER_RECORD })
            : undefined
        }
        onClick={() => {
          setOpening((current) => current + 1);
          setOpen(true);
        }}
        data-cy="custom-template-link"
      >
        <Icon boxSize={3.5} aria-hidden>
          <FiLink />
        </Icon>
        {t("record.link")}
      </Button>
      {opening > 0 ? (
        <LinkTemplateModal
          key={opening}
          kind={kind}
          linkedIds={linkedIds}
          isOpen={isOpen}
          isLoading={isLoading}
          onClose={() => setOpen(false)}
          onLink={async (ids) => {
            if ((await onLink(ids)) !== false) setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
