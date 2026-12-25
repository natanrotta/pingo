import { memo, useRef, type ChangeEvent } from "react";
import { Button, chakra, Flex } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiCode,
  FiEye,
  FiMonitor,
  FiSmartphone,
  FiUploadCloud,
  FiWand,
} from "@/shared/components/icons";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import type { PreviewDevice } from "./EmailPreview";
import { EmailVariableMenu } from "./EmailVariableMenu";

export type EditorView = "preview" | "html";

interface EmailTemplateToolbarProps {
  view: EditorView;
  onViewChange: (view: EditorView) => void;
  device: PreviewDevice;
  onDeviceChange: (device: PreviewDevice) => void;
  canFormat: boolean;
  onFormat: () => void;
  onInsert: (token: string) => void;
  onUpload: (file: File) => void;
}

/** The e-mail or its HTML, and the tools of each. */
export const EmailTemplateToolbar = memo(function EmailTemplateToolbar({
  view,
  onViewChange,
  device,
  onDeviceChange,
  canFormat,
  onFormat,
  onInsert,
  onUpload,
}: EmailTemplateToolbarProps) {
  const { t } = useTranslation("emailMarketing");
  const fileRef = useRef<HTMLInputElement>(null);
  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onUpload(file);
  };

  return (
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
        onChange={onViewChange}
        options={[
          { value: "preview", label: t("editor.preview"), icon: <FiEye /> },
          { value: "html", label: t("editor.html"), icon: <FiCode /> },
        ]}
      />
      {view === "preview" ? (
        <SegmentedControl<PreviewDevice>
          ariaLabel={t("editor.previewDevice")}
          value={device}
          onChange={onDeviceChange}
          options={[
            {
              value: "desktop",
              label: t("editor.desktop"),
              icon: <FiMonitor />,
            },
            {
              value: "mobile",
              label: t("editor.mobile"),
              icon: <FiSmartphone />,
            },
          ]}
        />
      ) : (
        <Flex gap="2">
          <EmailVariableMenu
            label={t("variables.insertHtml")}
            onInsert={onInsert}
            dataCy="email-variable-html"
          />
          <Button
            size="xs"
            variant="ghost"
            onClick={onFormat}
            disabled={!canFormat}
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
        onChange={handleFile}
        aria-label={t("editor.upload")}
        data-cy="email-template-upload"
      />
    </Flex>
  );
});
