import { Skeleton, Stack, Text } from "@chakra-ui/react";
import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { Notice } from "@/shared/components/ui/Notice";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";

export type Scope = "all" | "selected";

interface ScopeFieldProps {
  label: string;
  /** What each side of the choice says. */
  allLabel: string;
  selectedLabel: string;
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  /** `undefined` while they load. */
  options: readonly { id: string; label: string }[] | undefined;
  isError: boolean;
  loadError: string;
  /** Said when something chosen is not in the options any more. */
  deletedNotice: string;
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
}

/** Everything, or only what is chosen from a list. */
export function ScopeField({
  label,
  allLabel,
  selectedLabel,
  scope,
  onScopeChange,
  options,
  isError,
  loadError,
  deletedNotice,
  value,
  onChange,
  error,
}: ScopeFieldProps) {
  const known = value.filter((id) => options?.some((item) => item.id === id));

  return (
    <Stack gap="3" role="group" aria-label={label}>
      <Text textStyle="label">{label}</Text>
      <SegmentedControl<Scope>
        isFitted
        ariaLabel={label}
        value={scope}
        onChange={onScopeChange}
        options={[
          { value: "all", label: allLabel },
          { value: "selected", label: selectedLabel },
        ]}
      />
      {scope === "all" ? null : isError ? (
        <Notice tone="error">{loadError}</Notice>
      ) : !options ? (
        <Skeleton h="16" />
      ) : (
        <>
          {known.length < value.length ? (
            <Notice>{deletedNotice}</Notice>
          ) : null}
          {options.map(({ id, label: name }) => (
            <CheckboxField
              key={id}
              label={name}
              checked={value.includes(id)}
              // What was deleted leaves with the first change.
              onChange={(isOn) =>
                onChange(
                  isOn ? [...known, id] : known.filter((item) => item !== id),
                )
              }
            />
          ))}
        </>
      )}
      {error ? (
        <Text role="alert" fontSize="xs" color="status.error.fg">
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}
