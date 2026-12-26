import { memo, useMemo, useRef, useState } from "react";
import { Box, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AI_ACTION_KINDS, AI_ACTION_MODES } from "@pingo/shared-types";
import { OptionGroupHeader } from "@/shared/components/forms/OptionGroupHeader";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import type {
  AgentPolicy,
  AiActionKind,
  AiActionMode,
} from "@/modules/ai-actions/domain/entities/Agent";
import { policyGroups } from "@/modules/ai-actions/presentation/utils/agentForm";

interface AgentPolicyEditorProps {
  policy: AgentPolicy;
  onChange: (kind: AiActionKind, mode: AiActionMode) => void;
}

/**
 * "Aprovação": what the agent does by itself, what waits for a person and what
 * it may never do, one line for each action of the catalog. An action that can
 * never run without a person has "Direto" off.
 */
export const AgentPolicyEditor = memo(function AgentPolicyEditor({
  policy,
  onChange,
}: AgentPolicyEditorProps) {
  const { t } = useTranslation("aiActions");
  const [search, setSearch] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const groups = useMemo(
    () =>
      policyGroups(search, (kind) => ({
        label: t(`kinds.${kind}.label`),
        description: t(`kinds.${kind}.description`),
      })),
    [search, t],
  );
  const shown = groups.reduce((total, { rows }) => total + rows.length, 0);

  return (
    <Stack gap="1" flex="1" minH="0" data-cy="agent-policy">
      <Flex align="center" gap="3" px="5" pt="4" pb="1" flexShrink={0}>
        <Box flex="1" minW={0}>
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={(value) => {
              setSearch(value);
              if (list.current) list.current.scrollTop = 0;
            }}
            searchPlaceholder={t("policy.search")}
            searchLabel={t("policy.search")}
          />
        </Box>
        <Text
          fontSize="xs"
          color="text.muted"
          fontVariantNumeric="tabular-nums"
          flexShrink={0}
        >
          {t("policy.count", { shown, total: AI_ACTION_KINDS.length })}
        </Text>
      </Flex>
      <Stack
        gap="3"
        minH="0"
        overflowY="auto"
        scrollPaddingTop="10"
        px="5"
        pb="4"
        ref={list}
      >
        {groups.length === 0 ? (
          <Text fontSize="sm" color="text.muted" py="6" textAlign="center">
            {t("policy.empty")}
          </Text>
        ) : (
          groups.map(({ group, rows }) => (
            <Box key={group} role="group" aria-label={t(`groups.${group}`)}>
              <OptionGroupHeader label={t(`groups.${group}`)}>
                <CountBadge count={rows.length} />
              </OptionGroupHeader>
              <Stack gap="0">
                {rows.map(({ kind, label, description }) => (
                  <Flex
                    key={kind.key}
                    align="center"
                    gap="3"
                    py="2.5"
                    _notFirst={{ borderTopWidth: "1px" }}
                    borderColor="border.default"
                    direction={{ base: "column", md: "row" }}
                    alignItems={{ base: "stretch", md: "center" }}
                  >
                    <Box flex="1" minW={0}>
                      <Text fontSize="sm" fontWeight="medium">
                        {label}
                      </Text>
                      <Text fontSize="xs" color="text.muted">
                        {kind.directAllowed
                          ? description
                          : `${description} ${t("policy.neverDirect")}`}
                      </Text>
                    </Box>
                    <Box flexShrink={0}>
                      <SegmentedControl
                        ariaLabel={label}
                        value={policy[kind.key]}
                        onChange={(mode) => onChange(kind.key, mode)}
                        options={AI_ACTION_MODES.map((mode) => ({
                          value: mode,
                          label: t(`modes.${mode}`),
                          disabled: mode === "direct" && !kind.directAllowed,
                        }))}
                      />
                    </Box>
                  </Flex>
                ))}
              </Stack>
            </Box>
          ))
        )}
      </Stack>
    </Stack>
  );
});
