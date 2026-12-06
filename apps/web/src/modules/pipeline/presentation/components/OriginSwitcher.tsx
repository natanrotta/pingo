import { memo, useMemo, useRef, useState } from "react";
import { Box, Button, Flex, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TagDot } from "@/modules/contacts";
import type {
  PipelineGroup,
  PipelineGroupWithPipelines,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { filterOrigins } from "@/modules/pipeline/presentation/utils/originSelection";
import {
  FiCheck,
  FiChevronDown,
  FiEdit2,
  FiFolder,
  FiPlus,
  FiTrash2,
} from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";

interface OriginSwitcherProps {
  groups: PipelineGroupWithPipelines[];
  currentId: string | undefined;
  onSelect: (id: string) => void;
  onCreateGroup: () => void;
  onEditGroup: (group: PipelineGroup) => void;
  onDeleteGroup: (group: PipelineGroup) => void;
  onCreateOrigin: (groupId: string) => void;
}

/** The origin on the board, and every other one by group: a search, each
 *  group with a "+" for a new origin in it, edit and delete (never the
 *  default one's delete), and a new group at the foot. */
export const OriginSwitcher = memo(function OriginSwitcher({
  groups,
  currentId,
  onSelect,
  onCreateGroup,
  onEditGroup,
  onDeleteGroup,
  onCreateOrigin,
}: OriginSwitcherProps) {
  const { t } = useTranslation("pipeline");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const shown = useMemo(() => filterOrigins(groups, search), [groups, search]);
  const current = useMemo(() => {
    for (const group of groups) {
      const pipeline = group.pipelines.find(({ id }) => id === currentId);
      if (pipeline) return { group, pipeline };
    }
    return null;
  }, [groups, currentId]);

  // Every action leaves the selector, and runs once it is closed: a modal
  // opened sooner loses its focus to the trigger the selector hands it back
  // to, and closes at once.
  const pending = useRef<(() => void) | null>(null);
  const then = (action: () => void) => () => {
    pending.current = action;
    setOpen(false);
  };

  return (
    <PopoverRoot
      open={open}
      onOpenChange={({ open: next }) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
      positioning={{ placement: "bottom-start" }}
      onExitComplete={() => {
        const action = pending.current;
        pending.current = null;
        action?.();
      }}
      lazyMount
      unmountOnExit
    >
      <PopoverTrigger asChild>
        <Button variant="outline" maxW="320px" data-cy="pipeline-origin-switcher">
          {current ? (
            <>
              <Text as="span" aria-hidden>
                {current.group.emoji}
              </Text>
              <Text as="span" truncate>
                {current.pipeline.name}
              </Text>
            </>
          ) : (
            <Text as="span">{t("switcher.choose")}</Text>
          )}
          <Icon boxSize={3.5} color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      </PopoverTrigger>
      <PopoverContent w="340px" p="0" overflow="hidden">
        <Box p="2" borderBottomWidth="1px" borderColor="border.subtle">
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("switcher.search")}
          />
        </Box>
        <Stack gap="1" maxH="min(380px, var(--available-height))" overflowY="auto" p="1">
          {shown.length === 0 ? (
            <Text px="2" py="1.5" fontSize="sm" color="text.muted">
              {t("switcher.noResults")}
            </Text>
          ) : (
            shown.map((group) => (
              <Stack key={group.id} gap="0" role="group" aria-label={group.name} data-cy="pipeline-group">
                <Flex align="center" gap="2" px="2" minH="8">
                  <Text as="span" aria-hidden>
                    {group.emoji}
                  </Text>
                  <TagDot color={group.color} />
                  <Text flex="1" minW={0} textStyle="overline" color="text.muted" truncate>
                    {group.name}
                  </Text>
                  <IconButton
                    aria-label={t("switcher.newOriginIn", { group: group.name })}
                    size="2xs"
                    variant="ghost"
                    onClick={then(() => onCreateOrigin(group.id))}
                  >
                    <FiPlus />
                  </IconButton>
                  <IconButton
                    aria-label={t("switcher.editGroup", { group: group.name })}
                    size="2xs"
                    variant="ghost"
                    onClick={then(() => onEditGroup(group))}
                  >
                    <FiEdit2 />
                  </IconButton>
                  {group.isDefault ? null : (
                    <IconButton
                      aria-label={t("switcher.deleteGroup", { group: group.name })}
                      size="2xs"
                      variant="ghost"
                      onClick={then(() => onDeleteGroup(group))}
                    >
                      <FiTrash2 />
                    </IconButton>
                  )}
                </Flex>
                {group.pipelines.length === 0 ? (
                  <Text px="2" pl="8" py="1" fontSize="xs" color="text.muted">
                    {t("switcher.emptyGroup")}
                  </Text>
                ) : (
                  group.pipelines.map((pipeline) => {
                    const isCurrent = pipeline.id === currentId;
                    return (
                      <Button
                        key={pipeline.id}
                        variant="ghost"
                        size="sm"
                        justifyContent="flex-start"
                        pl="8"
                        aria-current={isCurrent || undefined}
                        bg={isCurrent ? "bg.muted" : undefined}
                        onClick={then(() => onSelect(pipeline.id))}
                        data-cy="pipeline-origin-option"
                      >
                        <Text as="span" flex="1" textAlign="start" truncate>
                          {pipeline.name}
                        </Text>
                        <Text as="span" fontSize="xs" color="text.muted">
                          {t("switcher.deals", { count: pipeline.dealCount })}
                        </Text>
                        <Icon boxSize={3.5} color="text.brand" visibility={isCurrent ? "visible" : "hidden"} aria-hidden>
                          <FiCheck />
                        </Icon>
                      </Button>
                    );
                  })
                )}
              </Stack>
            ))
          )}
        </Stack>
        <Box p="2" borderTopWidth="1px" borderColor="border.subtle">
          <Button size="sm" variant="ghost" w="full" onClick={then(onCreateGroup)} data-cy="pipeline-new-group">
            <FiFolder aria-hidden />
            {t("switcher.newGroup")}
          </Button>
        </Box>
      </PopoverContent>
    </PopoverRoot>
  );
});
