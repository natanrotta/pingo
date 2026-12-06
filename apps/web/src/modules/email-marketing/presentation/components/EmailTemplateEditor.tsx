import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  Box,
  Button,
  chakra,
  Flex,
  Grid,
  SimpleGrid,
  Text,
  Wrap,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_TEMPLATE_LIMITS, EMAIL_TEMPLATE_VARIABLES } from "@pingo/shared-types";
import { FormField } from "@/shared/components/forms/FormField";
import { TextAreaField } from "@/shared/components/forms/TextAreaField";
import {
  FiMonitor,
  FiSend,
  FiSmartphone,
  FiTrash2,
  FiUploadCloud,
} from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { Panel } from "@/shared/components/ui/Panel";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailRecipientSample } from "@pingo/shared-types";
import type {
  EmailTemplate,
  EmailTemplateVariable,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  EmailPreview,
  type PreviewDevice,
} from "@/modules/email-marketing/presentation/components/EmailPreview";
import { previewSubject } from "@/modules/email-marketing/presentation/utils/previewSubject";
import {
  useCreateEmailTemplate,
  useDeleteEmailTemplate,
  useSendTestEmail,
  useUpdateEmailTemplate,
} from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";
import {
  checkHtmlUpload,
  readHtmlFile,
} from "@/modules/email-marketing/presentation/utils/htmlUpload";
import {
  insertAtCursor,
  variableToken,
} from "@/modules/email-marketing/presentation/utils/insertAtCursor";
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

interface EmailTemplateEditorProps {
  /** Absent for a template not saved yet. */
  template?: EmailTemplate;
  /** The signed-in user: the sample of the preview and who the test goes to. */
  recipient: EmailRecipientSample;
  /** A new template was saved: the page moves to its address. */
  onCreated: (template: EmailTemplate) => void;
  onDeleted: () => void;
}

/**
 * The template editor: name, subject, preheader, the button's link and the
 * HTML (typed, pasted or uploaded), with the variables a click away and a
 * live preview beside it. "Enviar teste" saves first when there is something
 * to save, then sends the template to the user's own e-mail.
 */
export function EmailTemplateEditor({
  template,
  recipient,
  onCreated,
  onDeleted,
}: EmailTemplateEditorProps) {
  const { t } = useTranslation("emailMarketing");
  const { t: tc } = useTranslation("common");
  const { showSuccess, showError, showWarning } = useNotify();
  const create = useCreateEmailTemplate();
  const update = useUpdateEmailTemplate();
  const remove = useDeleteEmailTemplate();
  const sendTest = useSendTestEmail();

  const saved = useMemo(
    () => (template ? draftOf(template) : EMPTY_TEMPLATE),
    [template],
  );
  const [draft, setDraft] = useState<TemplateDraft>(saved);
  const [errors, setErrors] = useState<TemplateErrors>({});
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const htmlRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isDirty = !template || !isSameDraft(draft, saved);
  const isSaving = create.isPending || update.isPending;
  const isBusy = isSaving || sendTest.isPending || remove.isPending;

  const change = (field: TemplateField) => (value: string) => {
    setDraft((state) => ({ ...state, [field]: value }));
    setErrors((state) => ({ ...state, [field]: undefined }));
  };

  const insertVariable = (variable: EmailTemplateVariable) => {
    const field = htmlRef.current;
    const { value, cursor } = insertAtCursor(
      draft.html,
      variableToken(variable),
      field?.selectionStart,
      field?.selectionEnd,
    );
    change("html")(value);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(cursor, cursor);
    });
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
      return;
    }
    try {
      change("html")(await readHtmlFile(file));
    } catch {
      setErrors((state) => ({ ...state, html: "editor.errors.htmlRead" }));
    }
  };

  /** Saves when there is something to save; the saved template, or `null`
   *  when the draft is not valid or the API refused it. */
  const save = async (): Promise<EmailTemplate | null> => {
    if (template && !isDirty) return template;
    const invalid = validateTemplate(draft);
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      return null;
    }
    const input = templateInput(draft);
    try {
      const result = template
        ? await update.mutateAsync({ id: template.id, input })
        : await create.mutateAsync(input);
      // The editor and the preview show what was saved: the sanitized HTML,
      // which is what will be sent.
      setDraft(draftOf(result));
      if (result.html !== input.html) showWarning(t("editor.sanitized"));
      if (!template) onCreated(result);
      return result;
    } catch (error) {
      const refusal = templateFailure(error);
      if (refusal) setErrors((state) => ({ ...state, html: refusal }));
      else showError(error);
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
        onDeleted();
      },
      onSettled: () => setIsConfirmingDelete(false),
    });
  };

  const message = (field: TemplateField) =>
    errors[field]
      ? t(errors[field] as string, {
          token: variableToken("cta_url"),
          unsubscribe: variableToken("descadastro"),
        })
      : undefined;

  return (
    <Grid templateColumns={{ base: "1fr", xl: "minmax(0, 1fr) minmax(0, 1fr)" }} gap="5">
      <Panel>
        <Flex direction="column" gap="4" px="5" py="5">
          <SimpleGrid columns={{ base: 1, md: 2 }} gap="3.5">
            <FormField
              label={t("editor.name")}
              value={draft.name}
              onChange={change("name")}
              error={message("name")}
              maxLength={EMAIL_TEMPLATE_LIMITS.name}
              data-cy="email-template-name"
            />
            <FormField
              label={t("editor.ctaUrl")}
              type="url"
              value={draft.ctaUrl}
              onChange={change("ctaUrl")}
              error={message("ctaUrl")}
              helperText={t("editor.ctaUrlHelper", { token: variableToken("cta_url") })}
              placeholder="https://"
              maxLength={EMAIL_TEMPLATE_LIMITS.ctaUrl}
            />
          </SimpleGrid>
          <FormField
            label={t("editor.subject")}
            value={draft.subject}
            onChange={change("subject")}
            error={message("subject")}
            maxLength={EMAIL_TEMPLATE_LIMITS.subject}
          />
          <FormField
            label={t("editor.preheader")}
            value={draft.preheader}
            onChange={change("preheader")}
            helperText={t("editor.preheaderHelper")}
            maxLength={EMAIL_TEMPLATE_LIMITS.preheader}
          />
          <Box>
            <Flex align="center" justify="space-between" gap="2" mb="2" wrap="wrap">
              <Text fontSize="sm" color="text.secondary">
                {t("editor.variables")}
              </Text>
              <Wrap gap="1.5" role="group" aria-label={t("editor.variables")}>
                {EMAIL_TEMPLATE_VARIABLES.map((variable) => (
                  <Button
                    key={variable}
                    size="2xs"
                    variant="outline"
                    textStyle="mono"
                    onClick={() => insertVariable(variable)}
                    aria-label={t("editor.insertVariable", { variable })}
                  >
                    {variableToken(variable)}
                  </Button>
                ))}
              </Wrap>
            </Flex>
            <Text fontSize="xs" color="text.muted" mb="2">
              {t("editor.unsubscribeHelper", { token: variableToken("descadastro") })}
            </Text>
            <TextAreaField
              ref={htmlRef}
              label={t("editor.html")}
              value={draft.html}
              onChange={change("html")}
              error={message("html")}
              helperText={t("editor.htmlHelper")}
              textStyle="mono"
              fontSize="xs"
              rows={18}
              spellCheck={false}
              data-cy="email-template-html"
            />
            <chakra.input
              ref={fileRef}
              type="file"
              accept=".html,.htm,text/html"
              display="none"
              onChange={handleUpload}
              aria-label={t("editor.upload")}
              data-cy="email-template-upload"
            />
            <Button
              mt="2"
              size="xs"
              variant="ghost"
              onClick={() => fileRef.current?.click()}
            >
              <FiUploadCloud />
              {t("editor.upload")}
            </Button>
          </Box>
          <Flex
            justify="space-between"
            gap="2"
            pt="4"
            borderTopWidth="1px"
            borderColor="border.subtle"
            wrap="wrap"
          >
            {template ? (
              <Button
                size="sm"
                variant="ghost"
                colorPalette="red"
                onClick={() => setIsConfirmingDelete(true)}
                disabled={isBusy}
              >
                <FiTrash2 />
                {t("editor.delete")}
              </Button>
            ) : (
              <Box />
            )}
            <Flex gap="2" wrap="wrap">
              <Button
                size="sm"
                variant="outline"
                onClick={handleSendTest}
                loading={sendTest.isPending}
                disabled={isBusy && !sendTest.isPending}
                data-cy="email-template-send-test"
              >
                <FiSend />
                {t("editor.sendTest")}
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                loading={isSaving && !sendTest.isPending}
                disabled={!isDirty || isBusy}
                data-cy="email-template-save"
              >
                {tc("actions.save")}
              </Button>
            </Flex>
          </Flex>
        </Flex>
      </Panel>

      <Panel
        title={t("editor.preview")}
        description={t("editor.previewDescription", { name: recipient.name })}
        actions={
          <SegmentedControl<PreviewDevice>
            ariaLabel={t("editor.previewDevice")}
            value={device}
            onChange={setDevice}
            options={[
              { value: "desktop", label: t("editor.desktop"), icon: <FiMonitor /> },
              { value: "mobile", label: t("editor.mobile"), icon: <FiSmartphone /> },
            ]}
          />
        }
      >
        <Box px="5" py="5" bg="bg.sunken">
          <Text fontSize="sm" color="text.secondary" mb="2" truncate>
            <chakra.span fontWeight="600" color="text.primary">
              {t("editor.subject")}:
            </chakra.span>{" "}
            {draft.subject ? previewSubject(draft.subject, recipient) : "—"}
          </Text>
          <EmailPreview
            draft={draft}
            recipient={recipient}
            device={device}
            title={t("editor.preview")}
          />
        </Box>
      </Panel>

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
    </Grid>
  );
}
