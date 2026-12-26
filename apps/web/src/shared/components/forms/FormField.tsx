import { memo, type ReactNode, type Ref } from "react";
import { Input, InputGroup, type InputProps } from "@chakra-ui/react";
import { Field } from "@/components/ui/field";

interface FormFieldProps extends Omit<InputProps, "onChange"> {
  /** The input itself. */
  ref?: Ref<HTMLInputElement>;
  label?: string;
  error?: string;
  /** Optional helper copy rendered under the input when no error is present. */
  helperText?: string;
  value: string;
  onChange: (value: string) => void;
  /** Marks the label with the red asterisk (and the input `aria-required`). */
  required?: boolean;
  /** A muted glyph inside the field, before the text (an envelope). */
  startElement?: ReactNode;
  /** Muted text inside the field, after the text (a "0/40" counter). */
  endElement?: ReactNode;
}

export const FormField = memo(function FormField({
  label,
  error,
  helperText,
  value,
  onChange,
  required,
  startElement,
  endElement,
  flex,
  ...props
}: FormFieldProps) {
  const input = (
    <Input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      {...props}
    />
  );
  return (
    <Field
      flex={flex}
      minW={0}
      invalid={Boolean(error)}
      label={label}
      errorText={error}
      helperText={error ? undefined : helperText}
      required={required}
    >
      {startElement || endElement ? (
        <InputGroup
          startElement={startElement}
          startElementProps={{ color: "text.muted", pointerEvents: "none" }}
          endElement={endElement}
          endElementProps={{
            color: "text.muted",
            fontSize: "xs",
            textStyle: "numeric",
            pointerEvents: "none",
          }}
        >
          {input}
        </InputGroup>
      ) : (
        input
      )}
    </Field>
  );
});
