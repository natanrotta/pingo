import { memo, useMemo, useState } from "react";
import { Box, Button, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_CONTACT_CAMPAIGN_FILTERS } from "@pingo/shared-types";
import { Checkbox } from "@/components/ui/checkbox";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  CampaignOption,
  ContactCampaignFilter,
} from "@/modules/contacts/domain/entities/Contact";
import { toggleCampaign } from "@/modules/contacts/presentation/utils/campaignFilter";
import { moveOptionFocus } from "@/modules/contacts/presentation/utils/optionFocus";
import { FiChevronDown, FiMail } from "@/shared/components/icons";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";

type Side = keyof ContactCampaignFilter;

interface CampaignsFilterMenuProps {
  campaigns: CampaignOption[];
  value: ContactCampaignFilter;
  onChange: (value: ContactCampaignFilter) => void;
  dataCy?: string;
  /** `false` inside a modal: the list renders in the dialog, not over it. */
  portalled?: boolean;
}

/** The filter by e-mail campaigns: the contacts that took part in the
 *  campaigns checked ("Participou"), or that did not ("Não participou"). */
export const CampaignsFilterMenu = memo(function CampaignsFilterMenu({
  campaigns,
  value,
  onChange,
  dataCy = "contacts-campaigns-filter",
  portalled = true,
}: CampaignsFilterMenuProps) {
  const { t } = useTranslation("contacts");
  const [side, setSide] = useState<Side>("participated");
  const [search, setSearch] = useState("");
  const count = value.participated.length + value.notParticipated.length;
  const isActive = count > 0;
  const shown = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return term
      ? campaigns.filter((campaign) =>
          campaign.name.toLocaleLowerCase().includes(term),
        )
      : campaigns;
  }, [campaigns, search]);
  const isFull = value[side].length >= MAX_CONTACT_CAMPAIGN_FILTERS;

  return (
    <PopoverRoot
      positioning={{ placement: "bottom-end" }}
      onOpenChange={({ open }) => {
        if (!open) setSearch("");
      }}
      lazyMount
      unmountOnExit
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          data-cy={dataCy}
          data-active={isActive || undefined}
          aria-label={
            isActive ? t("campaignFilter.active", { count }) : undefined
          }
          borderColor={isActive ? "border.brand" : undefined}
          bg={isActive ? "bg.brand.subtle" : undefined}
          color={isActive ? "text.brand" : undefined}
        >
          <Icon boxSize={3.5} aria-hidden>
            <FiMail />
          </Icon>
          {t("campaignFilter.label")}
          {isActive ? <CountBadge count={count} variant="solid" /> : null}
          <Icon boxSize={3.5} color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      </PopoverTrigger>
      <PopoverContent w="300px" p="0" overflow="hidden" portalled={portalled}>
        <Box onKeyDown={moveOptionFocus}>
          <Stack
            gap="2"
            p="2"
            borderBottomWidth="1px"
            borderColor="border.subtle"
          >
            <Text textStyle="overline" color="text.muted" px="1" pt="1">
              {t("campaignFilter.title")}
            </Text>
            <SegmentedControl<Side>
              value={side}
              onChange={setSide}
              ariaLabel={t("campaignFilter.side")}
              isFitted
              options={[
                {
                  value: "participated",
                  label: t("campaignFilter.participated"),
                },
                {
                  value: "notParticipated",
                  label: t("campaignFilter.notParticipated"),
                },
              ]}
            />
            <FilterBar
              size="sm"
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder={t("campaignFilter.search")}
            />
          </Stack>
          <Stack
            gap="0"
            maxH="min(280px, var(--available-height))"
            overflowY="auto"
            p="1"
            role="group"
            aria-label={t(`campaignFilter.${side}`)}
          >
            {shown.length === 0 ? (
              <Text px="2" py="1.5" fontSize="sm" color="text.muted">
                {campaigns.length === 0
                  ? t("campaignFilter.none")
                  : t("campaignFilter.noResults")}
              </Text>
            ) : (
              shown.map((campaign) => {
                const isChecked = value[side].includes(campaign.id);
                return (
                  <Checkbox
                    key={campaign.id}
                    size="sm"
                    checked={isChecked}
                    disabled={!isChecked && isFull}
                    onCheckedChange={() =>
                      onChange(toggleCampaign(value, side, campaign.id))
                    }
                    px="2"
                    minH="8"
                    borderRadius="7px"
                    cursor="pointer"
                    _hover={{ bg: "bg.hover" }}
                    data-cy="campaign-filter-option"
                  >
                    <Text as="span" fontSize="sm" truncate>
                      {campaign.name}
                    </Text>
                  </Checkbox>
                );
              })
            )}
          </Stack>
        </Box>
        <Stack gap="1" p="2" borderTopWidth="1px" borderColor="border.subtle">
          {isFull ? (
            <Text fontSize="xs" color="text.muted" px="1">
              {t("campaignFilter.max", { count: MAX_CONTACT_CAMPAIGN_FILTERS })}
            </Text>
          ) : null}
          <Button
            size="xs"
            variant="ghost"
            onClick={() => onChange({ participated: [], notParticipated: [] })}
            disabled={!isActive}
            color="text.secondary"
          >
            {t("filter.clear")}
          </Button>
        </Stack>
      </PopoverContent>
    </PopoverRoot>
  );
});
