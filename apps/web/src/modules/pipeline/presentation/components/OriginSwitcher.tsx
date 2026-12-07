import { memo, useMemo, useRef, useState } from "react";
import { Box, Button, chakra, Flex, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import { tagTint } from "@/modules/contacts";
import type {
  Pipeline,
  PipelineGroup,
  PipelineGroupWithPipelines,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { filterOrigins } from "@/modules/pipeline/presentation/utils/originSelection";
import {
  FiCheck,
  FiChevronDown,
  FiChevronRight,
  FiEdit2,
  FiFolderPlus,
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
  /** A new origin in a group; `undefined` for the one on the board. */
  onCreateOrigin: (groupId: string | undefined) => void;
  onEditOrigin: (origin: Pipeline) => void;
  onDeleteOrigin: (origin: Pipeline) => void;
}

/** The group's emoji on a tile washed in its color. */
function GroupTile({ group, size }: { group: PipelineGroup; size: "sm" | "md" }) {
  return (
    <Flex
      as="span"
      aria-hidden
      align="center"
      justify="center"
      flexShrink={0}
      boxSize={size === "sm" ? "6" : "7"}
      borderRadius="md"
      bg={tagTint(group.color)}
      fontSize={size === "sm" ? "xs" : "sm"}
      lineHeight="1"
    >
      {group.emoji}
    </Flex>
  );
}

/** Shown on hover or focus of its own row (`data-row`), not of the group's. */
const hoverOnly = {
  opacity: 0,
  transition: "opacity 0.15s",
  css: {
    "[data-row]:hover > &, [data-row]:focus-within > &": { opacity: 1 },
    "@media (hover: none)": { opacity: 1 },
  },
} as const;

/** The origin on the board as "group › origin", and every origin by group: a
 *  search, each group with its count and a "+", each origin with its deals
 *  and stages; edit and delete on hover (never the default group's delete),
 *  and a new group or a new origin at the foot. */
export const OriginSwitcher = memo(function OriginSwitcher({
  groups,
  currentId,
  onSelect,
  onCreateGroup,
  onEditGroup,
  onDeleteGroup,
  onCreateOrigin,
  onEditOrigin,
  onDeleteOrigin,
}: OriginSwitcherProps) {
  const { t } = useTranslation("pipeline");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const shown = useMemo(() => filterOrigins(groups, search), [groups, search]);
  const originCount = useMemo(
    () => groups.reduce((total, group) => total + group.pipelines.length, 0),
    [groups],
  );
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
      positioning={{ placement: "bottom-start", gutter: 6 }}
      onExitComplete={() => {
        const action = pending.current;
        pending.current = null;
        action?.();
      }}
      lazyMount
      unmountOnExit
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          h="9"
          ps="1.5"
          pe="2.5"
          gap="2"
          maxW="380px"
          borderRadius="lg"
          bg="bg.surface"
          aria-label={
            current
              ? t("switcher.current", { group: current.group.name, origin: current.pipeline.name })
              : t("switcher.choose")
          }
          data-cy="pipeline-origin-switcher"
        >
          {current ? (
            <>
              <GroupTile group={current.group} size="sm" />
              <Text as="span" color="text.muted" fontWeight="normal" truncate maxW="120px">
                {current.group.name}
              </Text>
              <Icon boxSize="3" color="text.muted" aria-hidden>
                <FiChevronRight />
              </Icon>
              <Text as="span" fontWeight="semibold" color="text.primary" truncate>
                {current.pipeline.name}
              </Text>
            </>
          ) : (
            <Text as="span" ps="1">
              {t("switcher.choose")}
            </Text>
          )}
          <Icon boxSize="3.5" color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      </PopoverTrigger>
      <PopoverContent w="360px" p="0" overflow="hidden" borderRadius="xl">
        <Stack gap="2.5" px="3" pt="3" pb="2.5" borderBottomWidth="1px" borderColor="border.subtle">
          <Flex align="baseline" justify="space-between" gap="2">
            <Text fontSize="sm" fontWeight="semibold" color="text.primary">
              {t("switcher.title")}
            </Text>
            <Text fontSize="xs" color="text.muted">
              {t("switcher.origins", { count: originCount })} ·{" "}
              {t("switcher.groups", { count: groups.length })}
            </Text>
          </Flex>
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("switcher.search")}
          />
        </Stack>
        <Stack gap="2" maxH="min(400px, var(--available-height))" overflowY="auto" p="2">
          {shown.length === 0 ? (
            <Text px="2" py="3" fontSize="sm" color="text.muted" textAlign="center">
              {t("switcher.noResults")}
            </Text>
          ) : (
            shown.map((group) => (
              <Stack key={group.id} gap="1" role="group" aria-label={group.name} data-cy="pipeline-group">
                <Flex data-row align="center" gap="2" px="1.5" minH="9">
                  <GroupTile group={group} size="md" />
                  <Text minW={0} fontSize="sm" fontWeight="semibold" color="text.primary" truncate>
                    {group.name}
                  </Text>
                  {group.isDefault ? (
                    <Text
                      as="span"
                      flexShrink={0}
                      px="1.5"
                      py="0.5"
                      borderRadius="md"
                      bg="bg.emphasized"
                      fontSize="2xs"
                      fontWeight="medium"
                      color="text.muted"
                    >
                      {t("switcher.default")}
                    </Text>
                  ) : null}
                  <Box flex="1" />
                  <Flex gap="0.5" {...hoverOnly}>
                    <IconButton
                      aria-label={t("switcher.editGroup", { group: group.name })}
                      size="2xs"
                      variant="ghost"
                      color="text.muted"
                      onClick={then(() => onEditGroup(group))}
                    >
                      <FiEdit2 />
                    </IconButton>
                    {group.isDefault ? null : (
                      <IconButton
                        aria-label={t("switcher.deleteGroup", { group: group.name })}
                        size="2xs"
                        variant="ghost"
                        color="text.muted"
                        onClick={then(() => onDeleteGroup(group))}
                      >
                        <FiTrash2 />
                      </IconButton>
                    )}
                  </Flex>
                  <Text fontSize="xs" color="text.muted" flexShrink={0}>
                    {t("switcher.origins", { count: group.pipelines.length })}
                  </Text>
                  <IconButton
                    aria-label={t("switcher.newOriginIn", { group: group.name })}
                    size="2xs"
                    variant="ghost"
                    color="text.muted"
                    onClick={then(() => onCreateOrigin(group.id))}
                  >
                    <FiPlus />
                  </IconButton>
                </Flex>
                <Stack gap="0.5" ms="5" ps="2.5" borderStartWidth="1px" borderColor="border.subtle">
                  {group.pipelines.length === 0 ? (
                    <Text px="2" py="1.5" fontSize="xs" color="text.muted">
                      {t("switcher.emptyGroup")}
                    </Text>
                  ) : (
                    group.pipelines.map((pipeline) => {
                      const isCurrent = pipeline.id === currentId;
                      return (
                        <Flex
                          key={pipeline.id}
                          data-row
                          align="center"
                          gap="1"
                          pe="1.5"
                          borderRadius="lg"
                          bg={isCurrent ? "bg.emphasized" : undefined}
                          _hover={{ bg: isCurrent ? "bg.emphasized" : "bg.muted" }}
                        >
                          <chakra.button
                            type="button"
                            flex="1"
                            minW={0}
                            textAlign="start"
                            px="2.5"
                            py="1.5"
                            borderRadius="lg"
                            aria-current={isCurrent || undefined}
                            onClick={then(() => onSelect(pipeline.id))}
                            _focusVisible={{ outline: "2px solid", outlineColor: "border.brand" }}
                            data-cy="pipeline-origin-option"
                          >
                            <Text fontSize="sm" fontWeight="medium" color="text.primary" truncate>
                              {pipeline.name}
                            </Text>
                            <Text fontSize="xs" color="text.muted" truncate>
                              {t("switcher.deals", { count: pipeline.dealCount })} ·{" "}
                              {t("switcher.stages", { count: pipeline.stageCount })}
                            </Text>
                          </chakra.button>
                          <Flex gap="0.5" {...hoverOnly}>
                            <IconButton
                              aria-label={t("switcher.editOrigin", { origin: pipeline.name })}
                              size="2xs"
                              variant="ghost"
                              color="text.muted"
                              onClick={then(() => onEditOrigin(pipeline))}
                            >
                              <FiEdit2 />
                            </IconButton>
                            <IconButton
                              aria-label={t("switcher.deleteOrigin", { origin: pipeline.name })}
                              size="2xs"
                              variant="ghost"
                              color="text.muted"
                              onClick={then(() => onDeleteOrigin(pipeline))}
                            >
                              <FiTrash2 />
                            </IconButton>
                          </Flex>
                          <Icon
                            boxSize="3.5"
                            color="text.primary"
                            visibility={isCurrent ? "visible" : "hidden"}
                            aria-hidden
                          >
                            <FiCheck />
                          </Icon>
                        </Flex>
                      );
                    })
                  )}
                </Stack>
              </Stack>
            ))
          )}
        </Stack>
        <Flex gap="2" p="2.5" bg="bg.subtle" borderTopWidth="1px" borderColor="border.subtle">
          <Button
            size="sm"
            variant="outline"
            flex="1"
            bg="bg.surface"
            onClick={then(onCreateGroup)}
            data-cy="pipeline-new-group"
          >
            <FiFolderPlus aria-hidden />
            {t("switcher.newGroup")}
          </Button>
          <Button
            size="sm"
            flex="1"
            onClick={then(() => onCreateOrigin(current?.group.id))}
            data-cy="pipeline-new-origin"
          >
            <FiPlus aria-hidden />
            {t("switcher.newOrigin")}
          </Button>
        </Flex>
      </PopoverContent>
    </PopoverRoot>
  );
});
