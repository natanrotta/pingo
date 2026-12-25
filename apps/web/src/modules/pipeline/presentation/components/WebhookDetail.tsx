import { type ReactNode, useMemo } from "react";
import { Box, chakra, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { TagDot, type TagWithCount } from "@/modules/contacts";
import type { CustomFieldTemplate } from "@/modules/custom-fields";
import type {
  PipelineDetail,
  PipelineWebhook,
  PipelineWebhookTestResult,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  samplePayload,
  sampleRequest,
  webhookUrl,
} from "@/modules/pipeline/presentation/utils/pipelineWebhooks";
import {
  FiArrowRight,
  FiChevronLeft,
  FiKanban,
  FiUser,
  FiWebhook,
  type IconType,
} from "@/shared/components/icons";
import { DOTTED_GROUND } from "@/modules/pipeline/presentation/utils/webhookDisplay";
import {
  targetKey,
  targetOf,
} from "@/modules/pipeline/presentation/utils/webhookFields";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { CopyField } from "@/shared/components/ui/CopyField";
import { ReceivedLine } from "./WebhookList";
import { WebhookFieldLabel } from "./WebhookFieldLabel";
import { GlyphTile, WebhookTagChips } from "./WebhookParts";
import { WebhookAssigneeField } from "./WebhookAssigneeField";
import { WebhookTestPanel } from "./WebhookTestPanel";

interface WebhookDetailProps {
  webhook: PipelineWebhook;
  /** The origin it is in: its stages and its group's name. */
  detail: PipelineDetail;
  tags: ReadonlyMap<string, TagWithCount>;
  /** Undefined while they load. */
  templates: CustomFieldTemplate[] | undefined;
  now: number;
  onBack: () => void;
  onToggle: (webhook: PipelineWebhook, isActive: boolean) => void;
  /** Whether this person chooses who gets the leads (an ADMIN). */
  canAssign: boolean;
  /** The last simulation of this webhook, until it is closed. */
  testResult: PipelineWebhookTestResult | null;
  onDismissTest: () => void;
}

/** One webhook: what it receives, the contact and the deal it makes, its
 *  mapping, its URL (and token) and a request to copy. */
export function WebhookDetail({
  webhook,
  detail,
  tags,
  templates,
  now,
  onBack,
  onToggle,
  canAssign,
  testResult,
  onDismissTest,
}: WebhookDetailProps) {
  const { t, i18n } = useTranslation("pipeline");
  const url = webhookUrl(webhook.publicId);
  const example = useMemo(
    () =>
      sampleRequest(
        url,
        webhook.token,
        samplePayload(webhook.fields, templates),
      ),
    [url, webhook.token, webhook.fields, templates],
  );
  const isDeal = webhook.mode === "CONTACT_AND_DEAL";
  const stage =
    detail.stages.find((item) => item.id === webhook.stageId) ??
    detail.stages.find((item) => item.kind === "ENTRY");
  const noTags = (
    <Text fontSize="xs" color="text.muted">
      {t("webhooks.detail.noTags")}
    </Text>
  );

  return (
    // Holds what is only for a screen reader: placed past the body, it would let
    // the dialog itself scroll.
    <Stack gap="5" position="relative" data-cy="pipeline-webhook-detail">
      <chakra.button
        type="button"
        onClick={onBack}
        alignSelf="flex-start"
        display="inline-flex"
        alignItems="center"
        gap="1"
        fontSize="xs"
        color="text.muted"
        borderRadius="sm"
        _hover={{ color: "text.primary" }}
        _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
        data-cy="pipeline-webhook-back"
      >
        <Icon boxSize="3.5" aria-hidden>
          <FiChevronLeft />
        </Icon>
        {t("webhooks.back")}
      </chakra.button>

      <Flex align="center" gap="3">
        <Stack gap="0.5" flex="1" minW={0}>
          <Text
            fontSize="md"
            fontWeight="semibold"
            color="text.primary"
            truncate
          >
            {webhook.name}
          </Text>
          <Text fontSize="xs" color="text.muted">
            <ReceivedLine webhook={webhook} now={now} locale={i18n.language} />
          </Text>
        </Stack>
        <Switch
          size="sm"
          checked={webhook.isActive}
          onCheckedChange={({ checked }) => onToggle(webhook, checked)}
          inputProps={{
            "aria-label": t("webhooks.toggle", { name: webhook.name }),
          }}
          data-cy="pipeline-webhook-detail-active"
        >
          <Text as="span" fontSize="xs" color="text.secondary">
            {t(
              webhook.isActive
                ? "webhooks.status.active"
                : "webhooks.status.paused",
            )}
          </Text>
        </Switch>
      </Flex>

      {testResult ? (
        <WebhookTestPanel
          result={testResult}
          templates={templates}
          onDismiss={onDismissTest}
        />
      ) : null}

      <Grid
        templateColumns={{
          base: "1fr",
          sm: isDeal ? "1fr auto 1fr auto 1fr" : "1fr auto 1fr",
        }}
        alignItems="stretch"
        gap="2"
        p="2.5"
        borderRadius="xl"
        borderWidth="1px"
        borderColor="border.subtle"
        {...DOTTED_GROUND}
      >
        <StepCard icon={FiWebhook} label={t("webhooks.detail.receives")}>
          <Text fontSize="sm" fontWeight="semibold" color="text.primary">
            {t("webhooks.detail.post")}
          </Text>
          <Text fontSize="xs" color="text.muted">
            {t("webhooks.detail.mapped", { count: webhook.fields.length })}
          </Text>
        </StepCard>
        <StepArrow />
        <StepCard icon={FiUser} label={t("webhooks.detail.contact")}>
          <Text fontSize="sm" fontWeight="semibold" color="text.primary">
            {t(
              webhook.reuseContact
                ? "webhooks.detail.reuse"
                : "webhooks.detail.always",
            )}
          </Text>
          <WebhookTagChips
            tagIds={webhook.contactTagIds}
            tags={tags}
            empty={noTags}
          />
        </StepCard>
        {isDeal ? (
          <>
            <StepArrow />
            <StepCard icon={FiKanban} label={t("webhooks.detail.deal")}>
              <Flex align="center" gap="1.5" minW={0}>
                {stage ? <TagDot color={stage.color} /> : null}
                <Text
                  fontSize="sm"
                  fontWeight="semibold"
                  color="text.primary"
                  truncate
                >
                  {stage?.name}
                </Text>
              </Flex>
              <Text fontSize="xs" color="text.muted" truncate>
                {detail.group.name} › {detail.pipeline.name}
              </Text>
              <WebhookTagChips
                tagIds={webhook.dealTagIds}
                tags={tags}
                empty={noTags}
              />
            </StepCard>
          </>
        ) : null}
      </Grid>

      <WebhookAssigneeField webhook={webhook} canChoose={canAssign} />

      <Stack gap="2">
        <Flex align="baseline" gap="2" wrap="wrap">
          <Text fontSize="sm" fontWeight="semibold" color="text.primary">
            {t("webhooks.detail.mapping")}
          </Text>
          <Text fontSize="xs" color="text.muted">
            {t("webhooks.detail.mappingHint")}
          </Text>
        </Flex>
        <Box
          as="table"
          w="full"
          borderRadius="lg"
          borderWidth="1px"
          borderColor="border.subtle"
          overflow="hidden"
          css={{ borderCollapse: "separate", borderSpacing: 0 }}
          data-cy="pipeline-webhook-mapping"
        >
          <thead>
            <Box as="tr" bg="bg.subtle">
              <HeaderCell>{t("webhooks.detail.jsonField")}</HeaderCell>
              <HeaderCell aria-hidden />
              <HeaderCell>{t("webhooks.detail.pingoField")}</HeaderCell>
            </Box>
          </thead>
          <tbody>
            {webhook.fields.map((line) => (
              <tr key={targetKey(targetOf(line))}>
                <BodyCell>
                  <Box
                    as="code"
                    display="inline-block"
                    px="1.5"
                    py="0.5"
                    borderRadius="sm"
                    borderWidth="1px"
                    borderColor="border.subtle"
                    bg="bg.subtle"
                    textStyle="mono"
                    fontSize="xs"
                    color="text.primary"
                    wordBreak="break-all"
                  >
                    {line.key}
                  </Box>
                </BodyCell>
                <BodyCell w="8">
                  <Icon boxSize="3.5" color="text.muted" aria-hidden>
                    <FiArrowRight />
                  </Icon>
                </BodyCell>
                <BodyCell>
                  <WebhookFieldLabel
                    target={targetOf(line)}
                    templates={templates}
                  />
                </BodyCell>
              </tr>
            ))}
          </tbody>
        </Box>
        <Text fontSize="xs" color="text.muted">
          {t("webhooks.detail.ignored")}
        </Text>
      </Stack>

      <LabeledField label={t("webhooks.detail.url")}>
        <CopyField value={url} copyLabel={t("webhooks.detail.copyUrl")} />
      </LabeledField>
      {webhook.token ? (
        <LabeledField label={t("webhooks.detail.token")}>
          <CopyField
            value={webhook.token}
            copyLabel={t("webhooks.detail.copyToken")}
          />
        </LabeledField>
      ) : null}
      <LabeledField label={t("webhooks.detail.example")}>
        <Box position="relative">
          <Box
            as="pre"
            data-cy="pipeline-webhook-example"
            bg="bg.ink"
            color="text.onInk"
            borderRadius="lg"
            textStyle="mono"
            fontSize="xs"
            lineHeight="1.7"
            p="3.5"
            pr="10"
            whiteSpace="pre-wrap"
            wordBreak="break-all"
          >
            {example}
          </Box>
          <CopyButton
            value={example}
            ariaLabel={t("webhooks.detail.copyExample")}
            position="absolute"
            top="1.5"
            right="1.5"
            size="xs"
            color="text.rail"
            _hover={{ color: "text.onInk", bg: "border.rail" }}
          />
        </Box>
      </LabeledField>
    </Stack>
  );
}

function StepCard({
  icon,
  label,
  children,
}: {
  icon: IconType;
  label: string;
  children: ReactNode;
}) {
  return (
    <Stack
      gap="1.5"
      p="3"
      minW={0}
      borderRadius="lg"
      borderWidth="1px"
      borderColor="border.subtle"
      bg="bg.surface"
      boxShadow="shadow.card"
    >
      <Flex align="center" gap="2" mb="1">
        <GlyphTile icon={icon} />
        <Text
          fontSize="2xs"
          fontWeight="semibold"
          color="text.muted"
          textTransform="uppercase"
          letterSpacing="wide"
        >
          {label}
        </Text>
      </Flex>
      {children}
    </Stack>
  );
}

function StepArrow() {
  return (
    <Flex
      align="center"
      justify="center"
      display={{ base: "none", sm: "flex" }}
      aria-hidden
    >
      <Icon boxSize="3.5" color="text.muted">
        <FiArrowRight />
      </Icon>
    </Flex>
  );
}

function HeaderCell({
  children,
  ...rest
}: {
  children?: ReactNode;
  "aria-hidden"?: boolean;
}) {
  return (
    <Box
      as="th"
      textAlign="start"
      px="3"
      py="2"
      fontSize="2xs"
      fontWeight="semibold"
      color="text.muted"
      textTransform="uppercase"
      letterSpacing="wide"
      borderBottomWidth="1px"
      borderColor="border.subtle"
      {...rest}
    >
      {children}
    </Box>
  );
}

function BodyCell({ children, w }: { children: ReactNode; w?: string }) {
  return (
    <Box
      as="td"
      px="3"
      py="2"
      w={w}
      verticalAlign="middle"
      borderBottomWidth="1px"
      borderColor="border.subtle"
      css={{ "tr:last-of-type > &": { borderBottomWidth: 0 } }}
    >
      {children}
    </Box>
  );
}

function LabeledField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Stack gap="1.5">
      <Text fontSize="sm" fontWeight="medium" color="text.secondary">
        {label}
      </Text>
      {children}
    </Stack>
  );
}
