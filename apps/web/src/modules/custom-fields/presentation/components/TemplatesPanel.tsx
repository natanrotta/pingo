import { useState } from "react";
import {
  Box,
  Button,
  Flex,
  Link,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  useArchiveCustomFieldTemplate,
  useCustomFieldTemplates,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplate } from "@/modules/custom-fields/domain/entities/CustomField";
import { templatePath } from "@/modules/custom-fields/presentation/utils/templatePath";
import {
  FiArchive,
  FiArchiveRestore,
  FiEdit2,
  FiLayoutTemplate,
  FiPlus,
  FiTrash2,
} from "@/shared/components/icons";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { DeleteTemplateDialog } from "./DeleteTemplateDialog";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { searchTemplates } from "../utils/templateSearch";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { ToneTile } from "@/shared/components/ui/ToneTile";
import { useNotify } from "@/shared/hooks/useNotify";

/** Configurações › Campos personalizados: the account's templates. */
export function TemplatesPanel() {
  const { t } = useTranslation("customFields");
  const query = useCustomFieldTemplates();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<CustomFieldTemplate | null>(null);
  const open = (id: string | null) => navigate(templatePath(id));
  const [archiving, setArchiving] = useState<CustomFieldTemplate | null>(null);
  const archive = useArchiveCustomFieldTemplate();
  const { showSuccess } = useNotify();
  const setArchived = (id: string, isArchived: boolean) =>
    archive.mutate(
      { id, isArchived },
      {
        onSuccess: () =>
          showSuccess(t(isArchived ? "archive.done" : "archive.restored")),
        onSettled: () => setArchiving(null),
      },
    );
  const all = query.data ?? [];
  // The archived ones last.
  const templates = [
    ...all.filter(({ isArchived }) => !isArchived),
    ...all.filter(({ isArchived }) => isArchived),
  ];
  const [search, setSearch] = useState("");
  const visible = searchTemplates(templates, search);

  const newTemplate = (
    <Button asChild size="sm" data-cy="custom-template-new">
      <RouterLink to={templatePath(null)}>
        <FiPlus aria-hidden />
        {t("panel.new")}
      </RouterLink>
    </Button>
  );
  return (
    <>
      <Panel
        title={templates.length ? t("panel.title") : undefined}
        actions={newTemplate}
      >
        {query.isError ? (
          <Box p="5">
            <Notice
              tone="error"
              title={t("loadError.title")}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void query.refetch()}
                >
                  {t("loadError.retry")}
                </Button>
              }
            >
              {t("loadError.description")}
            </Notice>
          </Box>
        ) : query.isPending ? (
          <Stack gap="3" p="5" aria-hidden data-cy="custom-templates-skeleton">
            <Skeleton h="12" />
            <Skeleton h="12" />
            <Skeleton h="12" />
          </Stack>
        ) : templates.length === 0 ? (
          <Stack gap="0" align="center" pb="8">
            <EmptyState
              icon={FiLayoutTemplate}
              size="sm"
              title={t("panel.empty.title")}
              description={t("panel.empty.description")}
            />
            <Box mt="-4">{newTemplate}</Box>
          </Stack>
        ) : (
          <>
            {templates.length > 1 || search ? (
              <Box p="3" borderBottomWidth="1px" borderColor="border.subtle">
                <FilterBar
                  size="sm"
                  searchValue={search}
                  onSearchChange={setSearch}
                  searchPlaceholder={t("record.search")}
                />
              </Box>
            ) : null}
            {!visible.length ? (
              <Text color="text.muted" fontSize="sm" textAlign="center" py="8">
                {t("panel.noResults")}
              </Text>
            ) : null}
            <Box as="ul" listStyleType="none" data-cy="custom-templates">
              {visible.map((template, index) => (
                <Flex
                  as="li"
                  key={template.id}
                  align="center"
                  gap="3"
                  position="relative"
                  transition="background-color 150ms ease"
                  bg={template.isArchived ? "bg.muted" : undefined}
                  _hover={{ bg: "bg.hover" }}
                  px="4"
                  py="3.5"
                  borderTopWidth={index === 0 ? 0 : "1px"}
                  borderColor="border.subtle"
                >
                  <ToneTile
                    icon={template.isArchived ? FiArchive : FiLayoutTemplate}
                    tone={template.isArchived ? "neutral" : "info"}
                  />
                  <Flex
                    flex="1"
                    minW={0}
                    gap="2"
                    direction={{ base: "column", md: "row" }}
                    align={{ base: "start", md: "center" }}
                  >
                    <Box flex="1" minW={0} maxW="full">
                      <Flex align="center" columnGap="3" rowGap="1" wrap="wrap">
                        <Link
                          asChild
                          maxW="full"
                          fontSize="sm"
                          fontWeight="semibold"
                          color={
                            template.isArchived
                              ? "text.secondary"
                              : "text.primary"
                          }
                          textDecoration="none"
                          _hover={{
                            textDecoration: "none",
                            color: "text.brand",
                          }}
                          position="static"
                          _after={{
                            content: '""',
                            position: "absolute",
                            inset: 0,
                          }}
                        >
                          <RouterLink to={templatePath(template.id)}>
                            <Text as="span" truncate>
                              {template.name}
                            </Text>
                          </RouterLink>
                        </Link>
                        <Text fontSize="xs" color="text.muted">
                          {t("fields.count", { count: template.fields.length })}
                        </Text>
                      </Flex>
                      <Text fontSize="xs" color="text.muted" truncate mt="0.5">
                        {template.description ||
                          template.fields
                            .map((field) => field.label)
                            .join(" · ")}
                      </Text>
                    </Box>
                    <Flex gap="1.5" wrap="wrap">
                      {template.isArchived ? (
                        <StatusBadge
                          status="warning"
                          label={t("panel.archived")}
                        />
                      ) : null}
                      {!template.isArchived && template.appliesToContacts ? (
                        <StatusBadge
                          status="info"
                          label={t("panel.contacts")}
                          hideDot
                        />
                      ) : null}
                      {!template.isArchived && template.appliesToDeals ? (
                        <StatusBadge
                          status="info"
                          label={t("panel.deals")}
                          hideDot
                        />
                      ) : null}
                      {!template.isArchived &&
                      !template.appliesToContacts &&
                      !template.appliesToDeals ? (
                        <StatusBadge
                          status="neutral"
                          label={t("panel.manual")}
                          hideDot
                        />
                      ) : null}
                    </Flex>
                  </Flex>
                  <Box position="relative">
                    <ActionMenu
                      triggerLabel={t("panel.actions", { name: template.name })}
                      items={[
                        {
                          label: t("panel.edit"),
                          icon: FiEdit2,
                          onClick: () => open(template.id),
                        },
                        template.isArchived
                          ? {
                              label: t("panel.restore"),
                              icon: FiArchiveRestore,
                              onClick: () => setArchived(template.id, false),
                            }
                          : {
                              label: t("panel.archive"),
                              icon: FiArchive,
                              onClick: () => setArchiving(template),
                            },
                        {
                          label: t("panel.delete"),
                          icon: FiTrash2,
                          isDanger: true,
                          onClick: () => setDeleting(template),
                        },
                      ]}
                    />
                  </Box>
                </Flex>
              ))}
            </Box>
          </>
        )}
      </Panel>
      <ConfirmDialog
        isOpen={archiving !== null}
        onClose={() => setArchiving(null)}
        onConfirm={() => {
          if (archiving) setArchived(archiving.id, true);
        }}
        isLoading={archive.isPending}
        isDanger={false}
        title={t("archive.title", { name: archiving?.name ?? "" })}
        description={t("archive.description")}
        confirmLabel={t("panel.archive")}
      />
      <DeleteTemplateDialog
        template={deleting}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
