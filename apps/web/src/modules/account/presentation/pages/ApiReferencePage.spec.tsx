import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { McpReferenceDTO } from "@pingo/shared-types";
import { renderWithProviders } from "@/test/render";
import { REST_ENDPOINTS } from "@/modules/account/presentation/utils/publicApiReference";

const repositories = vi.hoisted(() => ({
  account: { getMcpReference: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { ApiReferencePage } = await import("./ApiReferencePage");

const REFERENCE: McpReferenceDTO = {
  instructions: "Pingo",
  tools: [
    {
      name: "contacts_list",
      title: "List contacts",
      description: "The account's contacts.",
      readOnly: true,
      inputSchema: {
        type: "object",
        properties: {
          limit: { type: "integer", description: "At most this many." },
        },
      },
    },
    {
      name: "deals_move",
      title: "Move a deal",
      description: "Moves a deal to another stage.",
      readOnly: false,
      inputSchema: {
        type: "object",
        properties: {
          dealId: { type: "string", description: "The deal." },
          stage: {
            type: "string",
            enum: ["open", "won"],
            description: "Where it goes.",
          },
        },
        required: ["dealId"],
      },
    },
  ],
  prompts: [
    {
      name: "daily_summary",
      title: "Daily summary",
      description: "What happened today.",
      arguments: [],
      tools: ["contacts_list"],
    },
  ],
};

const byCy = (cy: string) =>
  document.querySelector<HTMLElement>(`[data-cy="${cy}"]`);
const findByCy = (cy: string) =>
  waitFor(() => {
    const element = byCy(cy);
    expect(element).not.toBeNull();
    return element as HTMLElement;
  });

beforeEach(() => {
  vi.resetAllMocks();
  repositories.account.getMcpReference.mockResolvedValue(REFERENCE);
});

describe("ApiReferencePage", () => {
  it("lists every REST route, grouped, and opens one to show how to call it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ApiReferencePage />, {
      initialEntries: ["/api/reference"],
    });

    expect(
      screen.getByRole("heading", { name: "Referência da API e do MCP" }),
    ).toBeInTheDocument();
    for (const endpoint of REST_ENDPOINTS) {
      expect(byCy(`api-reference-rest-${endpoint.id}`)!).toBeInTheDocument();
    }
    expect(
      screen.getByRole("heading", { name: "Agentes" }),
    ).toBeInTheDocument();

    const item = byCy("api-reference-rest-contacts-import")!;
    const toggle = within(item).getByRole("button", { expanded: false });
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(item).getByText("Corpo de exemplo")).toBeInTheDocument();
    expect(
      within(item).getByText(/curl -X POST ".*\/api\/v1\/contacts\/import"/),
    ).toBeInTheDocument();
  });

  it("filters the routes by a word, and says when nothing matches", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ApiReferencePage />);

    await user.type(screen.getByRole("textbox"), "resend");
    expect(byCy("api-reference-rest-messages-resend")!).toBeInTheDocument();
    expect(byCy("api-reference-rest-devices-list")).toBeNull();

    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "zzz-nothing");
    expect(screen.getByText("Nada encontrado")).toBeInTheDocument();
  });

  it("shows the MCP tools from the server: reads and writes, their arguments and a call", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ApiReferencePage />, {
      initialEntries: ["/api/reference?surface=mcp"],
    });

    const move = await findByCy("api-reference-mcp-deals_move");
    expect(within(move).getByText("Escrita")).toBeInTheDocument();
    expect(
      within(byCy("api-reference-mcp-contacts_list")!).getByText("Leitura"),
    ).toBeInTheDocument();
    expect(byCy("api-reference-prompt-daily_summary")!).toBeInTheDocument();

    await user.click(within(move).getByRole("button", { expanded: false }));
    expect(within(move).getByText("dealId")).toBeInTheDocument();
    expect(within(move).getByText("obrigatório")).toBeInTheDocument();
    expect(within(move).getByText(/open \| won/)).toBeInTheDocument();
    expect(within(move).getByText(/"name": "deals_move"/)).toBeInTheDocument();
  });

  it("says so when the MCP list can't be read", async () => {
    repositories.account.getMcpReference.mockRejectedValue(new Error("down"));
    renderWithProviders(<ApiReferencePage />, {
      initialEntries: ["/api/reference?surface=mcp"],
    });
    expect(
      await screen.findByText(/Não foi possível carregar as ferramentas/),
    ).toBeInTheDocument();
  });

  it("shows the body of every event the webhooks deliver", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ApiReferencePage />, {
      initialEntries: ["/api/reference?surface=events"],
    });
    const item = await findByCy("api-reference-event-deal.stage_moved");
    expect(item).toHaveTextContent("Negócio mudou de etapa");
    await user.click(within(item).getByRole("button", { expanded: false }));
    expect(item).toHaveTextContent('"toStageName": "Proposta"');
    expect(byCy("api-reference-event-batch.completed")).not.toBeNull();

    await user.type(
      screen.getByPlaceholderText("Buscar rota, ferramenta ou palavra"),
      "etiqueta",
    );
    await waitFor(() =>
      expect(byCy("api-reference-event-deal.stage_moved")).toBeNull(),
    );
    expect(byCy("api-reference-event-contact.tagged")).not.toBeNull();
  });
});
