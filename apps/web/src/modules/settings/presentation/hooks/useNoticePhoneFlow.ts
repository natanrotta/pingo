import { useCallback, useState } from "react";
import { AI_NOTICE_CODE_LENGTH } from "@pingo/shared-types";
import {
  maskPhone,
  toInternationalDigits,
  unformatPhone,
} from "@/shared/utils/phone";
import {
  useConfirmAiNoticeCode,
  useSendAiNoticeCode,
  type AiNoticeSettings,
} from "@/modules/ai-actions";

/** An area code and a number, at the least. */
const MIN_PHONE_DIGITS = 10;

/**
 * The verification of the user's number: type it, get a code through the
 * notifier, confirm the code. A verified number is replaced only by going
 * through it again; a code still waiting (`pendingPhone`) opens on its step.
 */
export function useNoticePhoneFlow(
  settings: Pick<AiNoticeSettings, "phone" | "pendingPhone">,
) {
  const sendCode = useSendAiNoticeCode();
  const confirmCode = useConfirmAiNoticeCode();
  const { mutate: sendMutate } = sendCode;
  const { mutate: confirmMutate } = confirmCode;
  const hasVerified = settings.phone !== null;

  const [isChanging, setIsChanging] = useState(false);
  const [draft, setDraft] = useState(() =>
    settings.pendingPhone ? maskPhone(settings.pendingPhone) : "",
  );
  const [hasCodeStep, setHasCodeStep] = useState(
    settings.pendingPhone !== null,
  );
  const [code, setCode] = useState("");

  const changeDraft = useCallback(
    (value: string) => setDraft(maskPhone(value)),
    [],
  );
  const changeCode = useCallback(
    (value: string) =>
      setCode(unformatPhone(value).slice(0, AI_NOTICE_CODE_LENGTH)),
    [],
  );

  const startChange = useCallback(() => {
    setIsChanging(true);
    setDraft("");
    setCode("");
    setHasCodeStep(false);
  }, []);
  const cancel = useCallback(() => setIsChanging(false), []);

  const send = useCallback(
    (onSent: () => void) =>
      sendMutate(toInternationalDigits(draft), {
        onSuccess: () => {
          setHasCodeStep(true);
          setCode("");
          onSent();
        },
      }),
    [draft, sendMutate],
  );

  const confirm = useCallback(
    (onVerified: () => void) =>
      confirmMutate(code, {
        onSuccess: () => {
          setIsChanging(false);
          setHasCodeStep(false);
          setDraft("");
          setCode("");
          onVerified();
        },
      }),
    [code, confirmMutate],
  );

  return {
    /** The number field shows: there is no verified number, or it is being
     *  replaced. */
    isEditing: !hasVerified || isChanging,
    canCancel: hasVerified,
    draft,
    changeDraft,
    hasValidDraft: unformatPhone(draft).length >= MIN_PHONE_DIGITS,
    hasCodeStep,
    code,
    changeCode,
    hasFullCode: code.length === AI_NOTICE_CODE_LENGTH,
    startChange,
    cancel,
    send,
    isSending: sendCode.isPending,
    confirm,
    isConfirming: confirmCode.isPending,
  };
}
