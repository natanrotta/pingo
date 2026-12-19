import { FIELD_HEIGHT, fieldBase } from "@pingo/theme";
import { memo, useMemo, useState } from "react";
import { Box, chakra, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { EmailTemplate } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { FiCheck, FiChevronDown, FiFileText } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { searchTemplates } from "@/modules/email-marketing/presentation/utils/templateForm";

interface EmailTemplateSelectProps {
  templates: EmailTemplate[];
  value: string;
  onChange: (templateId: string) => void;
  /** The accessible name of the field. */
  label: string;
  error?: string;
  isLoading?: boolean;
}

/** The template of a campaign: a field that opens the templates, found by
 *  name or subject, each with its subject under its name. It renders inside
 *  the modal it sits in. */
export const EmailTemplateSelect = memo(function EmailTemplateSelect({
  templates,
  value,
  onChange,
  label,
  error,
  isLoading = false,
}: EmailTemplateSelectProps) {
  const { t } = useTranslation("emailMarketing");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const shown = useMemo(() => searchTemplates(templates, search), [templates, search]);
  const selected = templates.find((template) => template.id === value) ?? null;

  return (
    <PopoverRoot
      open={open}
      onOpenChange={({ open: next }) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
      positioning={{ placement: "bottom-start", sameWidth: true }}
      lazyMount
      unmountOnExit
    >
      <PopoverTrigger asChild>
        <chakra.button
          type="button"
          aria-label={label}
          aria-invalid={error ? true : undefined}
          {...fieldBase}
          display="flex"
          alignItems="center"
          gap="3"
          w="full"
          h={FIELD_HEIGHT}
          px="2.5"
          textAlign="start"
          borderColor={error ? "status.error.fg" : "border.default"}
          _expanded={{borderColor:"border.focus",boxShadow:"input-focus"}}
          data-cy="email-template-select"
        >
          <Icon boxSize="4" color="text.secondary" aria-hidden><FiFileText /></Icon>
          <Box flex="1" minW={0}>
            {selected ? (
              <Box display="flex" alignItems="center" gap="2" title={selected.subject}>
                <Text fontSize="sm" fontWeight="500" truncate>
                  {selected.name}
                </Text>
                <Text fontSize="xs" color="text.muted" truncate>
                  {selected.subject}
                </Text>
              </Box>
            ) : (
              <Text fontSize="sm" color="text.muted">
                {isLoading ? t("newCampaign.templateLoading") : t("newCampaign.templatePlaceholder")}
              </Text>
            )}
          </Box>
          <Icon boxSize="4" color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </chakra.button>
      </PopoverTrigger>
      <PopoverContent p="0" overflow="hidden" portalled={false}>
        <Box p="2" borderBottomWidth="1px" borderColor="border.subtle">
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("newCampaign.templateSearch")}
          />
        </Box>
        <Stack
          as="ul"
          role="listbox"
          aria-label={label}
          gap="0"
          p="1"
          maxH="min(280px, var(--available-height))"
          overflowY="auto"
        >
          {shown.length === 0 ? (
            <Text as="li" px="2" py="2" fontSize="sm" color="text.muted">
              {templates.length === 0
                ? t("newCampaign.noTemplates")
                : t("newCampaign.noTemplateResults")}
            </Text>
          ) : (
            shown.map((template) => {
              const isSelected = template.id === value;
              return (
                <chakra.li
                  key={template.id}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={0}
                  display="flex"
                  alignItems="center"
                  gap="2"
                  px="2"
                  py="1.5"
                  borderRadius="7px"
                  cursor="pointer"
                  bg={isSelected ? "bg.hover" : undefined}
                  _hover={{ bg: "bg.hover" }}
                  _focusVisible={{ bg: "bg.hover", outline: "none" }}
                  onClick={() => {
                    onChange(template.id);
                    setOpen(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onChange(template.id);
                      setOpen(false);
                    }
                  }}
                  data-cy="email-template-option"
                >
                  <Box flex="1" minW={0}>
                    <Text fontSize="sm" fontWeight="500" truncate>
                      {template.name}
                    </Text>
                    <Text fontSize="xs" color="text.muted" truncate>
                      {template.subject}
                    </Text>
                  </Box>
                  {isSelected ? (
                    <Icon boxSize="4" color="text.brand" aria-hidden>
                      <FiCheck />
                    </Icon>
                  ) : null}
                </chakra.li>
              );
            })
          )}
        </Stack>
      </PopoverContent>
    </PopoverRoot>
  );
});
