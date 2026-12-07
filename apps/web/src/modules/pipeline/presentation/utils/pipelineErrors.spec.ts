import { describe, expect, it } from "vitest";
import { AppError } from "@/core/errors/AppError";
import { pipelineErrorKey } from "./pipelineErrors";

describe("pipelineErrorKey", () => {
  it("says a taken name beside the field, and nothing else", () => {
    expect(pipelineErrorKey(new AppError("x", "PIPELINE_GROUP_NAME_TAKEN", 409))).toBe(
      "errors.groupNameTaken",
    );
    expect(pipelineErrorKey(new AppError("x", "PIPELINE_NAME_TAKEN", 409))).toBe(
      "errors.originNameTaken",
    );
    expect(pipelineErrorKey(new AppError("x", "PIPELINE_GROUP_DEFAULT", 409))).toBeNull();
    expect(pipelineErrorKey(new Error("x"))).toBeNull();
  });
});
