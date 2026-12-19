import {
  normalizeFeatureKeys,
  normalizeSeatFeatures,
} from "@pingo/shared-types";
import { BadRequestError } from "@shared/error";
export function featureSelection(current: string[], requested: string[]) {
  const previous = normalizeFeatureKeys(current);
  const selected = normalizeFeatureKeys(requested);
  if (selected.length !== requested.length)
    throw new BadRequestError("Invalid selection");
  const active = normalizeSeatFeatures(selected);
  return {
    previous,
    selected,
    added: selected.filter((k) => !previous.includes(k)),
    removed: previous.filter((k) => !selected.includes(k)),
    inactive: selected.filter((k) => !active.includes(k)),
    revoked: previous.filter((k) => !active.includes(k)),
  };
}
