import { ROUTE_PATHS } from "@/app/router/RoutePaths";

/** The board of an origin; with no id, the one `/pipeline` picks. */
export const pipelinePath = (id?: string): string =>
  ROUTE_PATHS.pipeline.replace("/:pipelineId?", id ? `/${encodeURIComponent(id)}` : "");
