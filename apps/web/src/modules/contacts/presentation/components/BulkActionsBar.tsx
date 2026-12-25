import { memo, useState, type ReactNode } from "react";
import {
  Button,
  chakra,
  Flex,
  Icon,
  IconButton,
  Portal,
  Text,
  useMediaQuery,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "@/components/ui/menu";
import type { TagWithCount } from "@/modules/contacts/domain/entities/Contact";
import { TagDot } from "@/modules/contacts/presentation/components/TagDot";
import { BulkTemplateModal, type RecordKind } from "@/modules/custom-fields";
import { RAIL_WIDTH, WIDE_SHELL_QUERY } from "@/shared/constants/layout";
import {
  FiTag,
  FiPlus,
  FiXCircle,
  FiLink,
  FiUnlink,
  FiChevronDown,
  FiTrash2,
  FiX,
} from "@/shared/components/icons";

interface BulkActionsBarProps {
  kind: RecordKind;
  ids: ReadonlySet<string>;
  children?: ReactNode;
  onDone: (ids: string[]) => void;
  canTag: boolean;
  tags: TagWithCount[];
  isBusy: boolean;
  onAddTag: (tagId: string) => void;
  onRemoveTag: (tagId: string) => void;
  onDelete: () => void;
  onClear: () => void;
}

export const BulkActionsBar = memo(function BulkActionsBar({
  kind,
  ids,
  canTag,
  children,
  onDone,
  tags,
  isBusy,
  onAddTag,
  onRemoveTag,
  onDelete,
  onClear,
}: BulkActionsBarProps) {
  const { t } = useTranslation("contacts");
  const { t: fields } = useTranslation("customFields");
  const [wide] = useMediaQuery([WIDE_SHELL_QUERY], { ssr: false });
  const [modal, setModal] = useState<"link" | "unlink" | null>(null);
  const prefix = kind === "contact" ? "contacts" : "deals";
  return (
    <>
      <Portal>
        <Flex
          position="fixed"
          insetInlineStart={wide ? RAIL_WIDTH : 0}
          insetInlineEnd="0"
          bottom={wide ? "6" : "calc(72px + env(safe-area-inset-bottom))"}
          zIndex="sticky"
          justify="center"
          px="3"
          pointerEvents="none"
        >
          <Flex
            role="region"
            aria-label={t(kind === "contact" ? "bulk.label" : "bulk.deals")}
            data-cy={prefix + "-bulk-bar"}
            animationStyle="pingo-rise-in"
            animationDuration="200ms"
            pointerEvents="auto"
            align="center"
            justify="center"
            gap={{ base: "0.5", md: "1" }}
            wrap="wrap"
            p="2"
            maxW="full"
            css={{
              "@media (max-width: 1100px)": {
                "& button": {
                  width: "36px",
                  height: "36px",
                  padding: 0,
                  minWidth: "0",
                },
                "& [data-caption], & button > svg:last-child:not(:first-child)":
                  { display: "none" },
              },
            }}
            bg="bg.surface"
            borderWidth="1px"
            borderColor="border.default"
            borderRadius="2xl"
            boxShadow="xl"
          >
            <Flex
              align="center"
              px={{ base: "2", md: "2.5" }}
              me="1"
              minH="8"
              bg="bg.brand.subtle"
              color="text.brand"
              borderRadius="lg"
            >
              <Text
                fontSize="sm"
                fontWeight="semibold"
                aria-live="polite"
                textStyle="numeric"
              >
                <chakra.span hideBelow="md">
                  {t("bulk.selected", { count: ids.size })}
                </chakra.span>
                <chakra.span
                  hideFrom="md"
                  aria-label={t("bulk.selected", { count: ids.size })}
                >
                  {ids.size}
                </chakra.span>
              </Text>
            </Flex>
            <MenuRoot positioning={{ placement: "top-start" }}>
              <MenuTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={fields("record.templates")}
                  title={fields("record.templates")}
                  disabled={isBusy}
                  data-cy={prefix + "-bulk-templates"}
                >
                  <FiLink />
                  <chakra.span data-caption="">
                    {fields("record.templates")}
                  </chakra.span>
                  <Icon boxSize={3} color="text.muted">
                    <FiChevronDown />
                  </Icon>
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuItem value="link" onClick={() => setModal("link")}>
                  <FiLink />
                  {fields("record.link")}
                </MenuItem>
                <MenuItem value="unlink" onClick={() => setModal("unlink")}>
                  <FiUnlink />
                  {fields("bulk.unlink")}
                </MenuItem>
              </MenuContent>
            </MenuRoot>
            {canTag ? (
              <>
                <TagActionMenu
                  label={t("bulk.addTag")}
                  tags={tags}
                  disabled={isBusy}
                  onPick={onAddTag}
                  dataCy={prefix + "-bulk-add-tag"}
                />
                <TagActionMenu
                  remove
                  label={t("bulk.removeTag")}
                  tags={tags}
                  disabled={isBusy}
                  onPick={onRemoveTag}
                  dataCy={prefix + "-bulk-remove-tag"}
                />
              </>
            ) : null}
            {children}
            <Button
              size="sm"
              variant="ghost"
              color="status.error.fg"
              _hover={{ bg: "status.error.bg" }}
              aria-label={t("bulk.delete")}
              title={t("bulk.delete")}
              onClick={onDelete}
              disabled={isBusy}
            >
              <FiTrash2 />
              <chakra.span data-caption="">{t("bulk.delete")}</chakra.span>
            </Button>
            <IconButton
              size="sm"
              variant="ghost"
              color="text.muted"
              aria-label={t("bulk.clear")}
              title={t("bulk.clear")}
              disabled={isBusy}
              onClick={onClear}
            >
              <FiX />
            </IconButton>
          </Flex>
        </Flex>
      </Portal>
      {modal ? (
        <BulkTemplateModal
          action={modal}
          ids={ids}
          kind={kind}
          onClose={() => setModal(null)}
          onDone={onDone}
        />
      ) : null}
    </>
  );
});

interface TagActionMenuProps {
  remove?: boolean;
  label: string;
  tags: TagWithCount[];
  disabled: boolean;
  onPick: (tagId: string) => void;
  dataCy: string;
}

function TagActionMenu({
  remove,
  label,
  tags,
  disabled,
  onPick,
  dataCy,
}: TagActionMenuProps) {
  const { t } = useTranslation("contacts");
  return (
    <MenuRoot positioning={{ placement: "top-start" }}>
      <MenuTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          data-cy={dataCy}
          aria-label={label}
          title={label}
        >
          <chakra.span position="relative" display="inline-flex" aria-hidden>
            <FiTag />
            <Icon
              position="absolute"
              bottom="-2px"
              right="-3px"
              bg="bg.surface"
              borderRadius="full"
              boxSize="10px"
            >
              {remove ? <FiXCircle /> : <FiPlus />}
            </Icon>
          </chakra.span>
          <chakra.span data-caption="">{label}</chakra.span>
          <Icon boxSize={3} color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      </MenuTrigger>
      <MenuContent
        maxW="min(90vw, 320px)"
        maxH="min(360px, var(--available-height))"
        overflowY="auto"
      >
        {tags.length === 0 ? (
          <MenuItem value="none" disabled>
            {t("filter.noTags")}
          </MenuItem>
        ) : (
          tags.map((tag) => (
            <MenuItem
              key={tag.id}
              value={tag.id}
              onClick={() => onPick(tag.id)}
            >
              <TagDot color={tag.color} />
              <chakra.span truncate>{tag.label}</chakra.span>
            </MenuItem>
          ))
        )}
      </MenuContent>
    </MenuRoot>
  );
}
