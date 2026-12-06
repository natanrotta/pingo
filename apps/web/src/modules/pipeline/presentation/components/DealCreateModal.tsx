import { useMemo, useState } from "react";
import { Box, Button, chakra, Flex, Spinner, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { DEAL_STATUSES, MAX_DEAL_LOST_REASON_LENGTH } from "@pingo/shared-types";
import {
  type Contact,
  type ContactFilter,
  NO_CAMPAIGN_FILTER,
  TagSelect,
  type TagWithCount,
  useContactsList,
} from "@/modules/contacts";
import type {
  DealStatus,
  PipelineDetail,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { useCreateDeal } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { FormField } from "@/shared/components/forms/FormField";
import { SelectField } from "@/shared/components/forms/SelectField";
import { FiPlus, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { useNotify } from "@/shared/hooks/useNotify";

/** How many contacts the search lists. */
const CONTACT_OPTIONS = 8;

const contactFilter = (search: string): ContactFilter => ({
  search,
  tagIds: [],
  tagMatch: "any",
  email: "any",
  createdFrom: null,
  createdTo: null,
  campaigns: NO_CAMPAIGN_FILTER,
});

interface DealCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The origin it goes in. Mount one modal per opening (`key`). */
  detail: PipelineDetail;
  /** The stage picked first ("+" of a column); Base when none. */
  initialStageId?: string;
  tags: TagWithCount[];
}

/** A contact of the base into the origin: which stage, which status (lost
 *  with a reason) and the deal's own tags. */
export function DealCreateModal({
  isOpen,
  onClose,
  detail,
  initialStageId,
  tags,
}: DealCreateModalProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess, showError } = useNotify();
  const openStages = useMemo(
    () => detail.stages.filter((stage) => stage.kind !== "EXIT"),
    [detail.stages],
  );
  const [contact, setContact] = useState<Contact | null>(null);
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const [stageId, setStageId] = useState(
    initialStageId ?? openStages[0]?.id ?? "",
  );
  const [status, setStatus] = useState<DealStatus>("OPEN");
  const [lostReason, setLostReason] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [showRequired, setShowRequired] = useState(false);
  const contacts = useContactsList(contactFilter(debounced.trim()), isOpen && !contact);
  const options = (contacts.data?.pages[0]?.contacts ?? []).slice(0, CONTACT_OPTIONS);
  const create = useCreateDeal(detail.pipeline.id);

  const submit = () => {
    if (!contact) {
      setShowRequired(true);
      return;
    }
    create.mutate(
      {
        contactId: contact.id,
        stageId,
        status,
        ...(status === "LOST" && lostReason.trim() ? { lostReason: lostReason.trim() } : {}),
        tagIds,
      },
      {
        onSuccess: () => {
          onClose();
          showSuccess(t("deals.create.done"));
        },
        onError: (error) => showError(error),
      },
    );
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("deals.create.title")}
      description={t("deals.create.description", { origin: detail.pipeline.name })}
      size="md"
      primaryActionLabel={t("deals.create.submit")}
      primaryActionIcon={<FiPlus aria-hidden />}
      onPrimaryAction={submit}
      isPrimaryLoading={create.isPending}
    >
      <Stack gap="4">
        <Stack gap="1.5">
          <Text fontSize="sm" fontWeight="medium">
            {t("deals.create.contact")}
          </Text>
          {contact ? (
            <Flex
              align="center"
              gap="2"
              p="2"
              borderRadius="10px"
              borderWidth="1px"
              borderColor="border.subtle"
              data-cy="pipeline-deal-contact"
            >
              <ChatAvatar name={contact.name} size="sm" />
              <Box flex="1" minW={0}>
                <Text fontSize="sm" fontWeight="semibold" truncate>
                  {contact.name}
                </Text>
                <Text fontSize="xs" color="text.muted" truncate>
                  {contact.email ?? contact.phone?.e164 ?? ""}
                </Text>
              </Box>
              <Button size="xs" variant="ghost" onClick={() => setContact(null)}>
                <FiX aria-hidden />
                {t("deals.create.change")}
              </Button>
            </Flex>
          ) : (
            <Stack gap="1.5">
              <FilterBar
                size="sm"
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder={t("deals.create.contactSearch")}
              />
              <Stack
                as="ul"
                role="listbox"
                aria-label={t("deals.create.contact")}
                gap="0.5"
                maxH="220px"
                overflowY="auto"
                listStyleType="none"
                data-cy="pipeline-deal-contact-options"
              >
                {contacts.isPending ? (
                  <Flex justify="center" py="3">
                    <Spinner size="sm" />
                  </Flex>
                ) : options.length === 0 ? (
                  <Text fontSize="sm" color="text.muted" py="2" px="1">
                    {t("deals.create.noContacts")}
                  </Text>
                ) : (
                  options.map((option) => (
                    <li key={option.id}>
                      <chakra.button
                        type="button"
                        role="option"
                        aria-selected={false}
                        display="flex"
                        alignItems="center"
                        gap="2"
                        w="full"
                        p="1.5"
                        borderRadius="8px"
                        textAlign="start"
                        _hover={{ bg: "bg.hover" }}
                        onClick={() => {
                          setContact(option);
                          setShowRequired(false);
                        }}
                      >
                        <ChatAvatar name={option.name} size="sm" />
                        <Box flex="1" minW={0}>
                          <Text fontSize="sm" truncate>
                            {option.name}
                          </Text>
                          <Text fontSize="xs" color="text.muted" truncate>
                            {option.email ?? option.phone?.e164 ?? ""}
                          </Text>
                        </Box>
                      </chakra.button>
                    </li>
                  ))
                )}
              </Stack>
              {showRequired ? (
                <Text fontSize="xs" color="status.error.fg" role="alert">
                  {t("deals.create.contactRequired")}
                </Text>
              ) : null}
            </Stack>
          )}
        </Stack>
        <Flex gap="4" wrap="wrap">
          <Box flex="1 1 180px">
            <SelectField
              label={t("deals.create.stage")}
              value={stageId}
              onChange={setStageId}
              options={openStages.map((stage) => ({ value: stage.id, label: stage.name }))}
            />
          </Box>
          <Stack gap="1.5" flex="1 1 220px">
            <Text fontSize="sm" fontWeight="medium">
              {t("deals.create.status")}
            </Text>
            <SegmentedControl<DealStatus>
              value={status}
              onChange={setStatus}
              options={DEAL_STATUSES.map((value) => ({
                value,
                label: t(`deals.status.${value}`),
              }))}
              ariaLabel={t("deals.create.status")}
              isFitted
            />
          </Stack>
        </Flex>
        {status === "LOST" ? (
          <FormField
            label={t("deals.close.reason")}
            value={lostReason}
            onChange={setLostReason}
            placeholder={t("deals.close.reasonPlaceholder")}
            maxLength={MAX_DEAL_LOST_REASON_LENGTH}
            autoComplete="off"
          />
        ) : null}
        <TagSelect
          tags={tags}
          value={tagIds}
          onChange={setTagIds}
          label={t("deals.create.tags")}
          placeholder={t("deals.tagsPlaceholder")}
        />
      </Stack>
    </AppModal>
  );
}
