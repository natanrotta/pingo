import { FieldError } from "@/shared/components/forms/FieldError";
import { useRef, useState } from "react";
import {
  Box,
  chakra,
  Flex,
  IconButton,
  Input,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MAX_CUSTOM_FIELD_OPTIONS,
} from "@pingo/shared-types";
import {
  addOption,
  canAddOption,
  type FieldDraft,
  removeOption,
} from "@/modules/custom-fields/presentation/utils/templateDraft";
import { FiPlus, FiX } from "@/shared/components/icons";

interface FieldOptionsEditorProps {
  field: FieldDraft;
  onChange: (field: FieldDraft) => void;
  newOption: string;
  onNewOptionChange: (label: string) => void;
  error?: string;
}

export function FieldOptionsEditor({
  field,
  onChange,
  newOption: label,
  onNewOptionChange: setLabel,
  error,
}: FieldOptionsEditorProps) {
  const { t } = useTranslation("customFields");
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [pasteError, setPasteError] = useState("");
  const full = field.options.length >= MAX_CUSTOM_FIELD_OPTIONS;
  const duplicate = !!label.trim() && !canAddOption(field, label);
  const limit = t("field.optionLimit", { max: MAX_CUSTOM_FIELD_OPTIONS });
  const feedback =
    pasteError || (duplicate ? t("field.errors.sameOption") : error);
  const add = (labels: string[]) => {
    let next = field;
    for (const name of labels) {
      if (!canAddOption(next, name)) continue;
      if (name.trim().length > MAX_CUSTOM_FIELD_LABEL_LENGTH)
        return setPasteError(
          t("field.optionTooLong", { max: MAX_CUSTOM_FIELD_LABEL_LENGTH }),
        );
      if (next.options.length >= MAX_CUSTOM_FIELD_OPTIONS)
        return setPasteError(limit);
      next = addOption(next, name);
    }
    if (next === field) return;
    onChange(next);
    setLabel("");
    setPasteError("");
    input.current?.focus();
    requestAnimationFrame(() => {
      if (list.current) list.current.scrollTop = list.current.scrollHeight;
    });
  };
  return (
    <Stack gap="1.5" role="group" aria-label={t("field.options")}>
      <Flex align="center" justify="space-between">
        <Text fontSize="sm" fontWeight="medium" color="text.secondary">
          {t("field.options")}
        </Text>
        <Text fontSize="xs" color="text.muted" textStyle="numeric">
          {field.options.length} / {MAX_CUSTOM_FIELD_OPTIONS}
        </Text>
      </Flex>
      <Box
        borderWidth="1px"
        borderColor={feedback ? "status.error.fg" : "border.default"}
        borderRadius="lg"
        _focusWithin={{ borderColor: "text.brand" }}
        transition="border-color 150ms"
      >
        {field.options.length > 0 && (
          <Flex
            ref={list}
            wrap="wrap"
            gap="1.5"
            maxH="28"
            overflowY="auto"
            p="2"
            pb="1"
          >
            {field.options.map((option, index) => (
              <Flex
                key={option.id}
                align="center"
                maxW="full"
                ps="2"
                borderRadius="md"
                bg="bg.muted"
                borderWidth="1px"
                borderColor="transparent"
                _focusWithin={{ borderColor: "text.brand", bg: "bg.surface" }}
                transition="background 150ms"
              >
                <chakra.input
                  aria-label={t("field.optionLabel", { number: index + 1 })}
                  value={option.label}
                  minW="3ch"
                  w={Math.max(3, option.label.length + 1) + "ch"}
                  maxW="22ch"
                  fontSize="sm"
                  outline="none"
                  css={{
                    "@supports (field-sizing: content)": {
                      fieldSizing: "content",
                      width: "auto",
                    },
                  }}
                  onChange={(event) =>
                    onChange({
                      ...field,
                      options: field.options.map((each) =>
                        each.id === option.id
                          ? { ...each, label: event.target.value }
                          : each,
                      ),
                    })
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      input.current?.focus();
                    }
                  }}
                  maxLength={MAX_CUSTOM_FIELD_LABEL_LENGTH}
                />
                <IconButton
                  aria-label={t("field.removeOption", { label: option.label })}
                  variant="ghost"
                  size="2xs"
                  color="text.muted"
                  _hover={{ color: "status.error.fg" }}
                  onClick={() => {
                    onChange(removeOption(field, option.id));
                    setPasteError("");
                    input.current?.focus();
                  }}
                >
                  <FiX />
                </IconButton>
              </Flex>
            ))}
          </Flex>
        )}
        <Flex align="center" gap="1" pe="1">
          <Input
            ref={input}
            aria-label={t("field.newOption")}
            placeholder={full ? limit : t("field.newOption")}
            value={label}
            readOnly={full}
            bg="transparent"
            borderRadius="inherit"
            border="none"
            px="2.5"
            flex="1"
            minW="0"
            _focusVisible={{ boxShadow: "none", outline: "none" }}
            onChange={(event) => {
              setPasteError("");
              setLabel(event.target.value);
            }}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text/plain");
              if (
                !/[\r\n\t]/.test(text) &&
                text.length <= MAX_CUSTOM_FIELD_LABEL_LENGTH
              )
                return;
              event.preventDefault();
              add([label, ...text.split(/[\r\n\t]+/)]);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing)
                return;
              event.preventDefault();
              if (!duplicate) add([label]);
            }}
            maxLength={MAX_CUSTOM_FIELD_LABEL_LENGTH}
            size="sm"
          />
          <IconButton
            size="2xs"
            variant="ghost"
            aria-label={t("field.addOption")}
            title={t("field.addOption")}
            color="text.brand"
            disabled={full || !label.trim() || duplicate}
            onClick={() => add([label])}
          >
            <FiPlus aria-hidden />
          </IconButton>
        </Flex>
      </Box>
      {feedback ? (
        <FieldError>{feedback}</FieldError>
      ) : (
        <Text fontSize="xs" color="text.muted">
          {t("field.optionsHint")}
        </Text>
      )}
    </Stack>
  );
}
