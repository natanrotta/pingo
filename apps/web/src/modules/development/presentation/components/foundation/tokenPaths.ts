type Leaf = { path: string };

export function tokenPaths(node: unknown, prefix = ""): Leaf[] {
  if (!node || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, child]) =>
    child && typeof child === "object" && "value" in child
      ? [{ path: `${prefix}${key}` }]
      : tokenPaths(child, `${prefix}${key}.`),
  );
}
