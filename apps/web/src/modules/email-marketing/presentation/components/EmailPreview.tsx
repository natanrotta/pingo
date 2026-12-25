import { memo, useMemo } from "react";
import { Box, chakra } from "@chakra-ui/react";
import {
  renderEmailHtml,
  withUnsubscribeFooter,
  type EmailVariableContact,
} from "@pingo/shared-types";

export type PreviewDevice = "desktop" | "mobile";

const WIDTH: Record<PreviewDevice, string> = {
  desktop: "100%",
  mobile: "375px",
};

interface EmailPreviewProps {
  html: string;
  /** Whose data fills the variables. */
  contact: EmailVariableContact;
  device?: PreviewDevice;
  title: string;
  height?: string;
}

/**
 * The e-mail as it is sent: the template's HTML with a contact's data and the
 * unsubscribe footer every campaign e-mail gets (its link leads nowhere
 * here), by the same functions the API sends with. It runs in a sandboxed frame with nothing allowed (no script,
 * no form, no navigation of the dashboard): what is pasted is not trusted.
 */
export const EmailPreview = memo(function EmailPreview({
  html: templateHtml,
  contact,
  device = "desktop",
  title,
  height = "640px",
}: EmailPreviewProps) {
  const html = useMemo(
    () => withUnsubscribeFooter(renderEmailHtml(templateHtml, contact), "#"),
    [templateHtml, contact],
  );

  return (
    <Box
      w={WIDTH[device]}
      maxW="full"
      mx="auto"
      h={height}
      bg="white"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="lg"
      overflow="hidden"
    >
      <chakra.iframe
        title={title}
        sandbox=""
        srcDoc={html}
        w="full"
        h="full"
        border="0"
        data-cy="email-preview"
      />
    </Box>
  );
});
