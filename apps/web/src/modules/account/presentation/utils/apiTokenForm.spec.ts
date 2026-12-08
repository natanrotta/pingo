import { describe, expect, it } from "vitest";
import {
  apiTokenValidators,
  buildApiTokenInput,
  INITIAL_API_TOKEN_FORM,
  type ApiTokenForm,
} from "./apiTokenForm";

const form = (overrides: Partial<ApiTokenForm>): ApiTokenForm => ({
  ...INITIAL_API_TOKEN_FORM,
  ...overrides,
});

describe("apiTokenForm", () => {
  it("starts as a token of every agent", () => {
    expect(INITIAL_API_TOKEN_FORM.agentAccess).toBe("all");
    expect(INITIAL_API_TOKEN_FORM.agentIds).toEqual([]);
  });

  it("needs a name, and an agent only when it chooses them", () => {
    expect(apiTokenValidators.name!(" ", form({}))).toBe("required");
    expect(apiTokenValidators.agentIds!([], form({}))).toBeNull();
    expect(
      apiTokenValidators.agentIds!([], form({ agentAccess: "selected" })),
    ).toBe("required");
    expect(
      apiTokenValidators.agentIds!(["a1"], form({ agentAccess: "selected" })),
    ).toBeNull();
  });

  it("builds the body with the trimmed name and no agents for every agent", () => {
    expect(
      buildApiTokenInput(form({ name: " Agente ", agentIds: ["a1"] })),
    ).toEqual({ name: "Agente", agentAccess: "all" });
  });

  it("sends the chosen agents", () => {
    expect(
      buildApiTokenInput(
        form({ name: "SDR", agentAccess: "selected", agentIds: ["a1", "a2"] }),
      ),
    ).toEqual({ name: "SDR", agentAccess: "selected", agentIds: ["a1", "a2"] });
  });
});
