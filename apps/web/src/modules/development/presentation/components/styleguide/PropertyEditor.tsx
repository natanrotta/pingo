import {
  cloneElement,
  useContext,
  useCallback,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Flex, Stack, Text } from "@chakra-ui/react";
import {
  CatalogBindings,
  type CatalogEditorProps,
  type CatalogScalar,
} from "@/shared/components/catalog/entry";
import { useGuideText } from "../../hooks/useGuideText";
import { PropertyField } from "./PropertyField";

type Edits = Record<string, string | boolean | number>;

export function PropertyEditor({
  element,
  fields,
  scenario,
  bind,
  outlet,
}: CatalogEditorProps) {
  const t = useGuideText();
  const bindings = useContext(CatalogBindings);
  const [edits, setEdits] = useState<Edits>({});
  const props: Record<string, unknown> = { ...element.props };
  const overrides: Record<string, unknown> = {};
  const inputs: ReactNode[] = [];
  const options: ReactNode[] = [];
  const toggles: ReactNode[] = [];
  const label = [props.label, props.title, props.children, props.name].find(
    (v) => typeof v === "string",
  );

  const change = useCallback(
    (name: string, next: Edits[string] | undefined) => {
      const original: Record<string, unknown> = { ...element.props };
      const setter = bindings[name] ?? original[bind[name]];
      if (typeof setter === "function") {
        if (next !== undefined) setter(next);
        return;
      }
      setEdits((prev) => {
        const copy = { ...prev };
        if (next === undefined) delete copy[name];
        else copy[name] = next;
        return copy;
      });
    },
    [bindings, bind, element],
  );

  function fieldFor(name: string, field: CatalogScalar, value: unknown) {
    const group =
      typeof field === "boolean"
        ? toggles
        : Array.isArray(field)
          ? options
          : inputs;
    group.push(
      <PropertyField
        key={name}
        name={name}
        field={field}
        value={edits[name] ?? value}
        onEdit={change}
      />,
    );
    return edits[name];
  }
  for (const [key, field] of Object.entries(fields)) {
    const value = props[key];
    if (typeof field === "object" && "items" in field) {
      if (!Array.isArray(value)) continue;
      const rows = value.map((item: Record<string, unknown>, index) => {
        let row = item;
        for (const [prop, input] of Object.entries(field.items)) {
          const edit = fieldFor(`${key}[${index}].${prop}`, input, item[prop]);
          if (edit !== undefined) row = { ...row, [prop]: edit };
        }
        return row;
      });
      if (rows.some((row, index) => row !== value[index]))
        overrides[key] = rows;
    } else {
      const edit = fieldFor(key, field, value);
      if (edit === undefined) continue;
      overrides[key] =
        key === "children" && Array.isArray(value)
          ? value.map((child) => (typeof child === "string" ? edit : child))
          : edit;
    }
  }
  const heading = t(scenario ? "scenario" : "properties");
  return (
    <>
      {cloneElement(element, overrides)}
      {outlet &&
        createPortal(
          <Stack
            gap={3}
            p={4}
            borderTopWidth="1px"
            borderColor="border.default"
            as="fieldset"
            aria-label={heading}
            minW={0}
          >
            <Flex align="center" justify="space-between" gap={2}>
              <Text textStyle="overline" color="text.muted">
                {heading}
              </Text>
              {label && (
                <Text fontSize="xs" color="text.muted" truncate>
                  {label}
                </Text>
              )}
            </Flex>
            {inputs.length > 0 && (
              <Flex align="end" gap={3} wrap="wrap">
                {inputs}
              </Flex>
            )}
            {options.length > 0 && (
              <Flex align="end" gap={3} wrap="wrap">
                {options}
              </Flex>
            )}
            {toggles.length > 0 && (
              <Flex gap={2} wrap="wrap">
                {toggles}
              </Flex>
            )}
          </Stack>,
          outlet,
        )}
    </>
  );
}
