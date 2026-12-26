/** The pipelines to choose from, each with the name of its group. */
export const pipelineOptions = (
  groups: readonly {
    name: string;
    pipelines: readonly { id: string; name: string }[];
  }[],
): { id: string; label: string }[] =>
  groups.flatMap((group) =>
    group.pipelines.map(({ id, name }) => ({
      id,
      label: `${group.name} · ${name}`,
    })),
  );
