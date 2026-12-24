export function sharedImports(source: string) {
  const names = new Set<string>();
  for (const match of source.matchAll(
    /^\s*import\s*\{([^}]*)\}\s*from\s*["'](?:(?:@\/|(?:\.\.\/)+)(?:shared|components)\/[^"']+|@chakra-ui\/react)["']/gm,
  )) {
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (/^(?:use)?[A-Z]\w*$/.test(name)) names.add(name);
    }
  }
  return names;
}
