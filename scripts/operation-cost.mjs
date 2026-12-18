// Aggregate structured API logs on stdin without retaining request payloads.
import { createInterface } from "node:readline";
const operations = new Map();
for await (const line of createInterface({ input: process.stdin })) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    continue;
  }
  if (
    row?.msg !== "http operation" ||
    !Number.isFinite(row.durationMs) ||
    row.durationMs < 0
  )
    continue;
  const { surface, resource, method, template, durationMs, status, outcome } =
    row;
  if (
    ![surface, resource, method, template].every((v) => typeof v === "string")
  )
    continue;
  const key = JSON.stringify([surface, resource, method, template]);
  const stat = operations.get(key) ?? {
    surface,
    resource,
    method,
    template,
    count: 0,
    totalMs: 0,
    maxMs: 0,
    limited: 0,
    failed: 0,
    aborted: 0,
  };
  stat.count++;
  stat.totalMs += durationMs;
  stat.maxMs = Math.max(stat.maxMs, durationMs);
  if (status === 429) stat.limited++;
  if (status >= 500) stat.failed++;
  if (outcome === "aborted") stat.aborted++;
  operations.set(key, stat);
}
console.log(
  JSON.stringify(
    [...operations.values()].sort((a, b) => b.totalMs - a.totalMs),
    null,
    2,
  ),
);
