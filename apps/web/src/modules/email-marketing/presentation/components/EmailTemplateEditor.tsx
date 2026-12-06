import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { Box, Button, chakra, Flex, Grid, Separator, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_TEMPLATE_LIMITS } from "@pingo/shared-types";
import { FormField } from "@/shared/components/forms/FormField";
import {
  FiCode,
  FiEye,
  FiMonitor,
  FiSend,
  FiSmartphone,
  FiTrash2,
  FiUploadCloud,
  FiWand,
} from "@/shared/components/icons";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { AppModal } from "@/shared/components/ui/AppModal";
import { CodeView } from "@/shared/components/ui/CodeView";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailTemplate } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  EmailPreview,
  type PreviewDevice,
} from "@/modules/email-marketing/presentation/components/EmailPreview";
import {
  useCreateEmailTemplate,
  useDeleteEmailTemplate,
  useSendTestEmail,
  useUpdateEmailTemplate,
} from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";
import {
  differsBeyondSpacing,
  formatHtml,
} from "@/modules/email-marketing/presentation/utils/htmlFormat";
import {
  checkHtmlUpload,
  readHtmlFile,
} from "@/modules/email-marketing/presentation/utils/htmlUpload";
import {
  draftOf,
  EMPTY_TEMPLATE,
  isSameDraft,
  templateFailure,
  templateInput,
  validateTemplate,
  type TemplateDraft,
  type TemplateErrors,
  type TemplateField,
} from "@/modules/email-marketing/presentation/utils/templateForm";

type EditorView = "preview" | "html";

interface EmailTemplateEditorProps {
  /** `null` for a new template. */
  template: EmailTemplate | null;
  onClose: () => void;
}

/**
 * The template editor, in a modal: the name and the subject on the left, the
 * e-mail on the right as it is sent (computer or phone) or its HTML in a code
 * editor, formatted to be read (typed, pasted or uploaded; "Formatar" lays it
 * out again). "Enviar teste" saves first when there is
 * something to save, then sends the template to the user's own e-mail.
 * Rendered only while open, with a key per template, so it starts from it.
 */
export function EmailTemplateEditor({ template: initial, onClose }: EmailTemplateEditorProps) {
  const { t } = useTranslation("emailMarketing");
  const { t: tc } = useTranslation("common");
  const { showSuccess, showError, showWarning } = useNotify();
  const create = useCreateEmailTemplate();
  const update = useUpdateEmailTemplate();
  const remove = useDeleteEmailTemplate();
  const sendTest = useSendTestEmail();

  // A new template, once saved, is edited as itself.
  const [template, setTemplate] = useState<EmailTemplate | null>(initial);
  const saved = useMemo(
    () => (template ? draftOf(template) : EMPTY_TEMPLATE),
    [template],
  );
  const [draft, setDraft] = useState<TemplateDraft>(saved);
  const [errors, setErrors] = useState<TemplateErrors>({});
  const [view, setView] = useState<EditorView>(initial ? "preview" : "html");
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const isDirty = !template || !isSameDraft(draft, saved);
  const isSaving = create.isPending || update.isPending;
  const isBusy = isSaving || sendTest.isPending || remove.isPending;

  const change = (field: TemplateField) => (value: string) => {
    setDraft((state) => ({ ...state, [field]: value }));
    setErrors((state) => ({ ...state, [field]: undefined }));
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const check = checkHtmlUpload(file);
    if (!check.ok) {
      setErrors((state) => ({
        ...state,
        html: check.error === "size" ? "editor.errors.htmlTooBig" : "editor.errors.htmlType",
      }));
      setView("html");
      return;
    }
    try {
      change("html")(formatHtml(await readHtmlFile(file)));
    } catch {
      setErrors((state) => ({ ...state, html: "editor.errors.htmlRead" }));
    }
    setView("html");
  };

  /** Saves when there is something to save; the saved template, or `null`
   *  when the draft is not valid or the API refused it. */
  const save = async (): Promise<EmailTemplate | null> => {
    if (template && !isDirty) return template;
    const invalid = validateTemplate(draft);
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      if (invalid.html) setView("html");
      return null;
    }
    const input = templateInput(draft);
    try {
      const result = template
        ? await update.mutateAsync({ id: template.id, input })
        : await create.mutateAsync(input);
      // The editor and the preview show what was saved: the sanitized HTML,
      // which is what will be sent.
      setTemplate(result);
      setDraft(draftOf(result));
      if (differsBeyondSpacing(result.html, input.html)) showWarning(t("editor.sanitized"));
      return result;
    } catch (error) {
      const refusal = templateFailure(error);
      if (refusal) {
        setErrors((state) => ({ ...state, html: refusal }));
        setView("html");
      } else showError(error);
      return null;
    }
  };

  const handleSave = async () => {
    const result = await save();
    if (result) showSuccess(t("editor.saved"));
  };

  const handleSendTest = async () => {
    const result = await save();
    if (!result) return;
    sendTest.mutate(result.id, {
      onSuccess: ({ to }) => showSuccess(t("editor.testSent", { to })),
    });
  };

  const handleDelete = () => {
    if (!template) return;
    remove.mutate(template.id, {
      onSuccess: () => {
        showSuccess(t("editor.deleted"));
        onClose();
      },
      onSettled: () => setIsConfirmingDelete(false),
    });
  };

  const message = (field: TemplateField) =>
    errors[field] ? t(errors[field] as string) : undefined;

  return (
    <AppModal
      isOpen
      onClose={onClose}
      title={template ? template.name : t("editor.newTitle")}
      maxW="1120px"
      height="min(760px, calc(100dvh - 4rem))"
      isBodyFlush
      hideFooter
      headerActions={
        <>
          <Button
            size="sm"
            onClick={handleSave}
            loading={isSaving && !sendTest.isPending}
            disabled={!isDirty || isBusy}
            data-cy="email-template-save"
          >
            {tc("actions.save")}
          </Button>
          <ActionMenu
            triggerLabel={t("editor.moreActions")}
            items={[
              {
                label: t("editor.sendTest"),
                icon: FiSend,
                onClick: handleSendTest,
                isDisabled: isBusy,
              },
              ...(template
                ? [
                    {
                      label: t("editor.delete"),
                      icon: FiTrash2,
                      onClick: () => setIsConfirmingDelete(true),
                      isDisabled: isBusy,
                      isDanger: true,
                    },
                  ]
                : []),
            ]}
          />
          <Separator orientation="vertical" h="5" ms="1" />
        </>
      }
    >
      <Grid
        templateColumns={{ base: "1fr", lg: "260px minmax(0, 1fr)" }}
        h="full"
        minH="0"
        data-cy="email-template-editor"
      >
        <Stack
          gap="3.5"
          px="4"
          py="4"
          borderRightWidth={{ lg: "1px" }}
          borderBottomWidth={{ base: "1px", lg: "0" }}
          borderColor="border.subtle"
        >
          <Text textStyle="overline" color="text.muted">
            {t("editor.config")}
          </Text>
          <FormField
            label={t("editor.name")}
            value={draft.name}
            onChange={change("name")}
            error={message("name")}
            maxLength={EMAIL_TEMPLATE_LIMITS.name}
            data-cy="email-template-name"
          />
          <FormField
            label={t("editor.subject")}
            value={draft.subject}
            onChange={change("subject")}
            error={message("subject")}
            maxLength={EMAIL_TEMPLATE_LIMITS.subject}
            data-cy="email-template-subject"
          />
          <Text fontSize="xs" color="text.muted">
            {t("editor.footerNote")}
          </Text>
        </Stack>

        <Flex direction="column" minH="0" bg="bg.sunken">
          <Flex
            align="center"
            justify="space-between"
            gap="2"
            wrap="wrap"
            px="4"
            py="2"
            borderBottomWidth="1px"
            borderColor="border.subtle"
            bg="bg.surface"
          >
            <SegmentedControl<EditorView>
              ariaLabel={t("editor.view")}
              value={view}
              onChange={setView}
              options={[
                { value: "preview", label: t("editor.preview"), icon: <FiEye /> },
                { value: "html", label: t("editor.html"), icon: <FiCode /> },
              ]}
            />
            {view === "preview" ? (
              <SegmentedControl<PreviewDevice>
                ariaLabel={t("editor.previewDevice")}
                value={device}
                onChange={setDevice}
                options={[
                  { value: "desktop", label: t("editor.desktop"), icon: <FiMonitor /> },
                  { value: "mobile", label: t("editor.mobile"), icon: <FiSmartphone /> },
                ]}
              />
            ) : (
              <Flex gap="2">
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => change("html")(formatHtml(draft.html))}
                  disabled={!draft.html.trim()}
                  data-cy="email-template-format"
                >
                  <FiWand />
                  {t("editor.format")}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => fileRef.current?.click()}
                >
                  <FiUploadCloud />
                  {t("editor.uploadShort")}
                </Button>
              </Flex>
            )}
            <chakra.input
              ref={fileRef}
              type="file"
              accept=".html,.htm,text/html"
              display="none"
              onChange={handleUpload}
              aria-label={t("editor.upload")}
              data-cy="email-template-upload"
            />
          </Flex>
          <Box flex="1" minH="0" overflowY="auto" px="4" py="4">
            {view === "preview" ? (
              <Stack gap="2">
                <Text fontSize="sm" color="text.secondary" truncate>
                  <chakra.span fontWeight="600" color="text.primary">
                    {t("editor.subject")}:
                  </chakra.span>{" "}
                  {draft.subject || "—"}
                </Text>
                <EmailPreview
                  html={draft.html}
                  device={device}
                  title={t("editor.previewTitle")}
                />
              </Stack>
            ) : (
              <Stack gap="2" h="full" minH="320px">
                <CodeView
                  value={draft.html}
                  onChange={change("html")}
                  ariaLabel={t("editor.htmlCode")}
                  isInvalid={Boolean(errors.html)}
                  describedBy="email-template-html-note"
                  dataCy="email-template-html"
                  minH="0"
                />
                <Text
                  id="email-template-html-note"
                  fontSize="xs"
                  color={errors.html ? "status.error.fg" : "text.muted"}
                  role={errors.html ? "alert" : undefined}
                >
                  {message("html") ?? t("editor.htmlHelper")}
                </Text>
              </Stack>
            )}
          </Box>
        </Flex>
      </Grid>

      <ConfirmDialog
        isOpen={isConfirmingDelete}
        onClose={() => setIsConfirmingDelete(false)}
        onConfirm={handleDelete}
        title={t("editor.deleteTitle")}
        description={t("editor.deleteDescription", { name: template?.name ?? "" })}
        confirmLabel={t("editor.delete")}
        isLoading={remove.isPending}
        isDanger
      />
    </AppModal>
  );
}
