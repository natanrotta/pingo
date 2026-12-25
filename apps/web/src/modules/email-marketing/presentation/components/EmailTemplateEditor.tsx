import { useMemo, useRef, useState } from "react";
import { Box, Button, Flex, Grid, Separator, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_TEMPLATE_LIMITS } from "@pingo/shared-types";
import { FormField } from "@/shared/components/forms/FormField";
import type { Contact } from "@/modules/contacts";
import { FiSend, FiTrash2 } from "@/shared/components/icons";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { AppModal } from "@/shared/components/ui/AppModal";
import { CodeView, type CodeViewHandle } from "@/shared/components/ui/CodeView";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailTemplate } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import type { PreviewDevice } from "@/modules/email-marketing/presentation/components/EmailPreview";
import { EmailTemplatePreview } from "@/modules/email-marketing/presentation/components/EmailTemplatePreview";
import {
  EmailTemplateToolbar,
  type EditorView,
} from "@/modules/email-marketing/presentation/components/EmailTemplateToolbar";
import { EmailVariableMenu } from "@/modules/email-marketing/presentation/components/EmailVariableMenu";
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
  changedInput,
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

interface EmailTemplateEditorProps {
  /** `null` for a new template. */
  template: EmailTemplate | null;
  onClose: () => void;
}

/**
 * The template editor, in a modal: the name and the subject on the left, the
 * e-mail on the right as it is sent (computer or phone) or its HTML in a code
 * editor, formatted to be read (typed, pasted or uploaded; "Formatar" lays it
 * out again). The contact's data goes in as `{{contato.nome}}`, and the preview
 * shows it with a contact's own. "Enviar teste" saves first when there is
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
  const [previewContact, setPreviewContact] = useState<Contact | null>(null);
  const codeRef = useRef<CodeViewHandle>(null);
  const subjectRef = useRef<HTMLInputElement>(null);

  const isDirty = !template || !isSameDraft(draft, saved);
  const isSaving = create.isPending || update.isPending;
  const isBusy = isSaving || sendTest.isPending || remove.isPending;

  const change = (field: TemplateField) => (value: string) => {
    setDraft((state) => ({ ...state, [field]: value }));
    setErrors((state) => ({ ...state, [field]: undefined }));
  };

  /** Where the cursor was in the subject, in place of what was selected. */
  const insertInSubject = (token: string) => {
    const input = subjectRef.current;
    const start = input?.selectionStart ?? draft.subject.length;
    const end = input?.selectionEnd ?? start;
    const subject = draft.subject.slice(0, start) + token + draft.subject.slice(end);
    if (subject.length <= EMAIL_TEMPLATE_LIMITS.subject) change("subject")(subject);
  };

  const handleUpload = async (file: File) => {
    const check = checkHtmlUpload(file);
    if (!check.ok) {
      setErrors((state) => ({
        ...state,
        html: {
          key: check.error === "size" ? "editor.errors.htmlTooBig" : "editor.errors.htmlType",
        },
      }));
      setView("html");
      return;
    }
    try {
      change("html")(formatHtml(await readHtmlFile(file)));
    } catch {
      setErrors((state) => ({ ...state, html: { key: "editor.errors.htmlRead" } }));
    }
    setView("html");
  };

  /** Saves when there is something to save; the saved template, or `null`
   *  when the draft is not valid or the API refused it. */
  const save = async (): Promise<EmailTemplate | null> => {
    if (template && !isDirty) return template;
    const invalid = validateTemplate(draft, saved);
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      if (invalid.html) setView("html");
      return null;
    }
    const input = templateInput(draft);
    try {
      const result = template
        ? await update.mutateAsync({ id: template.id, input: changedInput(draft, saved) })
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
        setErrors((state) => ({ ...state, ...refusal }));
        if (refusal.html) setView("html");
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

  const message = (field: TemplateField) => {
    const error = errors[field];
    return error && t(error.key, { ...error.values });
  };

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
          <Stack gap="1" align="flex-start">
            <FormField
              ref={subjectRef}
              label={t("editor.subject")}
              value={draft.subject}
              onChange={change("subject")}
              error={message("subject")}
              maxLength={EMAIL_TEMPLATE_LIMITS.subject}
              data-cy="email-template-subject"
            />
            <EmailVariableMenu
              label={t("variables.insertSubject")}
              onInsert={insertInSubject}
              dataCy="email-variable-subject"
            />
          </Stack>
          <Text fontSize="xs" color="text.muted">
            {t("editor.footerNote")}
          </Text>
        </Stack>

        <Flex direction="column" minH="0" bg="bg.sunken">
          <EmailTemplateToolbar
            view={view}
            onViewChange={setView}
            device={device}
            onDeviceChange={setDevice}
            canFormat={Boolean(draft.html.trim())}
            onFormat={() => change("html")(formatHtml(draft.html))}
            onInsert={(token) => codeRef.current?.insert(token)}
            onUpload={handleUpload}
          />
          <Box flex="1" minH="0" overflowY="auto" px="4" py="4">
            {view === "preview" ? (
              <EmailTemplatePreview
                subject={draft.subject}
                html={draft.html}
                device={device}
                contact={previewContact}
                onContactChange={setPreviewContact}
              />
            ) : (
              <Stack gap="2" h="full" minH="320px">
                <CodeView
                  ref={codeRef}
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
