/** A JSON Schema, tied to the type of what it describes. */
export interface Output<T> {
  readonly schema: Record<string, unknown>;
  /** The key may be absent. */
  readonly isOptional?: true;
  /** Only for the compiler. */
  readonly is?: T;
}

interface Optional<T> extends Output<T> {
  readonly isOptional: true;
}

type Fields = Record<string, Output<unknown>>;
type OptionalKeys<F extends Fields> = {
  [K in keyof F]: F[K] extends Optional<unknown> ? K : never;
}[keyof F];
type TypeOf<O> = O extends Output<infer T> ? T : never;
type RecordOf<F extends Fields> = {
  [K in Exclude<keyof F, OptionalKeys<F>>]: TypeOf<F[K]>;
} & { [K in OptionalKeys<F>]?: TypeOf<F[K]> | undefined };

export const text: Output<string> = { schema: { type: "string" } };
export const number: Output<number> = { schema: { type: "number" } };
export const flag: Output<boolean> = { schema: { type: "boolean" } };
/** Its shape depends on something else, and the tool's description says it. */
export const anything: Output<unknown> = { schema: {} };

export const list = <T>(item: Output<T>): Output<readonly T[]> => ({
  schema: { type: "array", items: item.schema },
});

export const nullable = <T>({ schema }: Output<T>): Output<T | null> => ({
  schema:
    typeof schema["type"] === "string" && schema["type"] !== "object"
      ? { ...schema, type: [schema["type"], "null"] }
      : { anyOf: [schema, { type: "null" }] },
});

export const optional = <T>({ schema }: Output<T>): Optional<T> => ({
  schema,
  isOptional: true,
});

/** Open: a field that is not here yet does not make an answer invalid. */
export const record = <F extends Fields>(fields: F): Output<RecordOf<F>> => ({
  schema: {
    type: "object",
    properties: Object.fromEntries(
      Object.entries(fields).map(([key, { schema }]) => [key, schema]),
    ),
    required: Object.keys(fields).filter((key) => !fields[key]?.isOptional),
  },
});

const answers = new WeakMap<Output<unknown>, Record<string, unknown>>();

/**
 * What every tool that reads answers in `structuredContent`: the data and,
 * when third parties wrote part of it, what to do with it. The same object
 * every time: the server is built on every request, and the SDK compiles, and
 * keeps, each schema object it sees.
 */
export const answerSchema = (
  output: Output<unknown>,
): Record<string, unknown> => {
  const known = answers.get(output);
  if (known) return known;
  const schema = {
    type: "object",
    properties: { notice: { type: "string" }, data: output.schema },
    required: ["data"],
  };
  answers.set(output, schema);
  return schema;
};
