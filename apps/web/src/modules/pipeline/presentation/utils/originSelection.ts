import type { PipelineGroupWithPipelines } from "@/modules/pipeline/domain/entities/Pipeline";

/** The groups whose name or one of whose origins matches the search; a group
 *  that matches by name keeps all its origins. */
export function filterOrigins(
  groups: PipelineGroupWithPipelines[],
  search: string,
): PipelineGroupWithPipelines[] {
  const term = search.trim().toLocaleLowerCase();
  if (!term) return groups;
  return groups.flatMap((group) => {
    if (group.name.toLocaleLowerCase().includes(term)) return [group];
    const pipelines = group.pipelines.filter((pipeline) =>
      pipeline.name.toLocaleLowerCase().includes(term),
    );
    return pipelines.length > 0 ? [{ ...group, pipelines }] : [];
  });
}

/** The origin `/pipeline` opens: the one opened last, if it still exists,
 *  else the first one; null when there is none. */
export function pickOrigin(
  groups: PipelineGroupWithPipelines[],
  lastId: string | null,
): string | null {
  const all = groups.flatMap((group) => group.pipelines);
  return (all.find((pipeline) => pipeline.id === lastId) ?? all[0])?.id ?? null;
}
