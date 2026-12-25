import { Button, Flex, Stack } from "@chakra-ui/react";
import { MAX_DEAL_NOTE_LENGTH } from "@pingo/shared-types";
import { useTranslation } from "react-i18next";
import { TextAreaField } from "@/shared/components/forms/TextAreaField";

interface DealNoteFieldProps {
  text: string;
  onTextChange: (text: string) => void;
  isAdding: boolean;
  onAdd: () => void;
}

/** Writes a note in the deal. Its button saves the note alone; saving the
 *  deal saves the one being written too. */
export function DealNoteField({
  text,
  onTextChange,
  isAdding,
  onAdd,
}: DealNoteFieldProps) {
  const { t } = useTranslation("pipeline");
  return (
    <Stack gap="2" data-cy="deal-note">
      <TextAreaField
        label={t("deals.history.note.label")}
        placeholder={t("deals.history.note.placeholder")}
        helperText={t("deals.history.note.help")}
        value={text}
        onChange={onTextChange}
        maxLength={MAX_DEAL_NOTE_LENGTH}
        rows={3}
        disabled={isAdding}
      />
      <Flex justify="flex-end">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!text.trim()}
          loading={isAdding}
          onClick={onAdd}
        >
          {t("deals.history.note.add")}
        </Button>
      </Flex>
    </Stack>
  );
}
