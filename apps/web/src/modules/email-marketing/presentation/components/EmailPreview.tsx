import { memo, useMemo } from "react";
import { Box, chakra } from "@chakra-ui/react";
import { renderEmailTemplate } from "@pingo/shared-types";
import type { EmailRecipientSample } from "@pingo/shared-types";
import type { TemplateDraft } from "@/modules/email-marketing/presentation/utils/templateForm";

export type PreviewDevice = "desktop" | "mobile";

const WIDTH: Record<PreviewDevice, string> = {
  desktop: "100%",
  mobile: "375px",
};

interface EmailPreviewProps {
  draft: Pick<TemplateDraft, "subject" | "preheader" | "ctaUrl" | "html">;
  recipient: EmailRecipientSample;
  device?: PreviewDevice;
  title: string;
  height?: string;
}

/**
 * The e-mail as one person gets it, rendered by the same function the API
 * sends with. It runs in a sandboxed frame with nothing allowed (no script,
 * no form, no navigation of the dashboard): what is pasted is not trusted.
 */
export const EmailPreview = memo(function EmailPreview({
  draft,
  recipient,
  device = "desktop",
  title,
  height = "640px",
}: EmailPreviewProps) {
  const html = useMemo(
    () =>
      renderEmailTemplate(
        { ...draft, preheader: draft.preheader.trim() || null },
        recipient,
        "preview",
        // The footer the person gets when the template has no
        // {{descadastro}}; its link leads nowhere here.
        { unsubscribeUrl: "#" },
      ).html,
    [draft, recipient],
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
      transition="width 200ms ease"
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
