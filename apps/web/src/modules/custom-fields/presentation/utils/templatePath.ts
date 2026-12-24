import { generatePath } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";

/** In the place of an id: a template not saved yet. */
export const NEW_TEMPLATE = "new";

export const TEMPLATES_PATH = `${ROUTE_PATHS.settings}?tab=custom-fields`;

export const templatePath = (id: string | null) =>
  generatePath(ROUTE_PATHS.customFieldTemplate, {
    templateId: id ?? NEW_TEMPLATE,
  });
