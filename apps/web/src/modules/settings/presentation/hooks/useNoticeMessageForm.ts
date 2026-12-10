import { useCallback, useMemo, useState } from "react";
import type { AiNoticeVariable } from "@pingo/shared-types";
import {
  useUpdateAiNoticeSettings,
  type AiNoticeSettings,
} from "@/modules/ai-actions";
import {
  appendNoticeVariable,
  missingNoticeVariables,
  normalizeNoticeWord,
} from "@/modules/settings/presentation/utils/noticeMessage";

interface NoticeMessageDraft {
  body: string;
  yesWord: string;
  noWord: string;
}

const draftOf = ({
  body,
  yesWord,
  noWord,
}: AiNoticeSettings): NoticeMessageDraft => ({ body, yesWord, noWord });

/**
 * The approval message being edited: its text and the two answers. It starts
 * from what is saved and goes back to it (or to the default) with the API's
 * answer. A message without a required variable, or with an empty answer, is
 * not saved.
 */
export function useNoticeMessageForm(settings: AiNoticeSettings) {
  const update = useUpdateAiNoticeSettings();
  const { mutate } = update;
  const [draft, setDraft] = useState(() => draftOf(settings));

  const setBody = useCallback(
    (body: string) => setDraft((current) => ({ ...current, body })),
    [],
  );
  const setYesWord = useCallback(
    (value: string) =>
      setDraft((current) => ({
        ...current,
        yesWord: normalizeNoticeWord(value),
      })),
    [],
  );
  const setNoWord = useCallback(
    (value: string) =>
      setDraft((current) => ({
        ...current,
        noWord: normalizeNoticeWord(value),
      })),
    [],
  );
  const addVariable = useCallback(
    (variable: AiNoticeVariable) =>
      setDraft((current) => ({
        ...current,
        body: appendNoticeVariable(current.body, variable),
      })),
    [],
  );

  const missing = useMemo(
    () => missingNoticeVariables(draft.body),
    [draft.body],
  );
  const isDirty =
    draft.body !== settings.body ||
    draft.yesWord !== settings.yesWord ||
    draft.noWord !== settings.noWord;
  const isDefault =
    draft.body === settings.defaultBody &&
    draft.yesWord === settings.defaultYesWord &&
    draft.noWord === settings.defaultNoWord &&
    !isDirty;
  const hasWords =
    draft.yesWord.trim() !== "" && draft.noWord.trim() !== "";

  const save = useCallback(
    (onSaved: () => void) =>
      mutate(draft, {
        onSuccess: (saved) => {
          setDraft(draftOf(saved));
          onSaved();
        },
      }),
    [draft, mutate],
  );

  const restore = useCallback(
    (onRestored: () => void) =>
      mutate(
        { body: null, yesWord: null, noWord: null },
        {
          onSuccess: (saved) => {
            setDraft(draftOf(saved));
            onRestored();
          },
        },
      ),
    [mutate],
  );

  return {
    draft,
    setBody,
    setYesWord,
    setNoWord,
    addVariable,
    /** The required variables the text lacks. */
    missing,
    isDirty,
    /** Nothing on the form nor saved differs from Pingo's own message. */
    isDefault,
    canSave: isDirty && missing.length === 0 && hasWords,
    isSaving: update.isPending,
    save,
    restore,
  };
}
