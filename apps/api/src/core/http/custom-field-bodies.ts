/**
 * The paths whose body may carry custom fields, exactly: the 10 KB of the
 * default parser does not fit one long rich text answer.
 */
export const CUSTOM_FIELD_BODIES = [
  /^\/api\/custom-fields\/templates(?:\/[^/]+)?\/?$/,
  /^\/api\/contacts\/?$/,
  /^\/api\/pipeline\/pipelines\/[^/]+\/deals\/?$/,
  /^\/api\/(?:contacts|pipeline\/deals)\/[^/]+\/custom-fields\/values\/?$/,
];
