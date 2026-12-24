import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { WIDE_SHELL_QUERY } from "@/shared/constants/layout";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";

vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({
    user: { name: "Ana Teste", email: "ana@teste.com" },
    signOut: vi.fn(),
    isSubmitting: false,
    updateProfile: vi.fn(),
  }),
}));

const { AppShell } = await import("./AppShell");

const originalMatchMedia = window.matchMedia;

/** The setup's `matchMedia` matches nothing: a narrow screen. */
function useWideScreen() {
  window.matchMedia = (query: string) =>
    ({
      ...originalMatchMedia(query),
      matches: query === WIDE_SHELL_QUERY,
    }) as MediaQueryList;
}

afterEach(() => {
  vi.unstubAllEnvs();
  window.matchMedia = originalMatchMedia;
});

function renderShell(path: string, hasUnread = false) {
  return renderWithProviders(
    <AppShell hasUnread={hasUnread}>
      <p>page</p>
    </AppShell>,
    { initialEntries: [path] },
  );
}

const DOT = '[data-cy="nav-unread-dot"]';
const COUNT = '[data-cy="nav-count"]';
const nav = () =>
  screen.getByRole("navigation", { name: "Navegação principal" });
const link = (name: RegExp) => within(nav()).getByRole("link", { name });

describe("AppShell on a wide screen", () => {
  it("marks the item of the route as the current page, and follows it", async () => {
    useWideScreen();
    renderShell("/devices/abc");

    expect(link(/^Dispositivos$/)).toHaveAttribute("aria-current", "page");
    expect(
      within(nav())
        .getAllByRole("link")
        .filter((item) => item.hasAttribute("aria-current")),
    ).toHaveLength(1);

    await userEvent.click(link(/^Modelos$/));
    expect(link(/^Modelos$/)).toHaveAttribute("aria-current", "page");
    expect(link(/^Dispositivos$/)).not.toHaveAttribute("aria-current");
  });

  it("marks nothing on a route with no item of its own (Configurações)", () => {
    useWideScreen();
    renderShell(ROUTE_PATHS.settings);

    expect(within(nav()).getAllByRole("link")).toHaveLength(8);
    expect(document.querySelector("[aria-current]")).not.toBeInTheDocument();
  });

  it("links to the styleguide and highlights its gallery in development", () => {
    useWideScreen();
    renderShell(`${ROUTE_PATHS.styleguide}/gallery`);

    expect(link(/^Styleguide$/)).toHaveAttribute(
      "href",
      ROUTE_PATHS.styleguide,
    );
    expect(link(/^Styleguide$/)).toHaveAttribute("aria-current", "page");
  });

  it("omits the styleguide outside development", () => {
    vi.stubEnv("DEV", false);
    useWideScreen();
    renderShell("/inbox");

    const links = within(nav()).getAllByRole("link");
    expect(links).toHaveLength(7);
    expect(links[links.length - 1]).toHaveAccessibleName("Ações da IA");
    expect(
      within(nav()).queryByRole("link", { name: "Styleguide" }),
    ).toBeNull();
  });

  it("lists the main links, the development shortcut and the account menu", () => {
    useWideScreen();
    renderShell("/inbox");

    expect(
      within(nav())
        .getAllByRole("link")
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual([
      "Conversas",
      "Contatos",
      "Pipeline",
      "E-mail",
      "Dispositivos",
      "Modelos",
      "Ações da IA",
      "Styleguide",
    ]);
    expect(screen.getByRole("button", { name: "Sua conta" })).toBeVisible();
    expect(screen.getByText("page")).toBeInTheDocument();
  });

  it("moves between the items with the arrows, Home and End", async () => {
    useWideScreen();
    renderShell("/inbox");

    link(/^Conversas$/).focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(link(/^Contatos$/)).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(link(/^Styleguide$/)).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(link(/^Conversas$/)).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(link(/^Styleguide$/)).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(link(/^Conversas$/)).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(link(/^Conversas$/)).toHaveAttribute("aria-current", "page");
  });

  it("puts the unread dot on Conversas only while a chat is unread", () => {
    useWideScreen();
    const { rerender } = renderShell("/devices", true);

    const inbox = link(/^Conversas, com mensagens não lidas$/);
    expect(inbox.querySelector(DOT)).toBeInTheDocument();
    expect(document.querySelectorAll(DOT)).toHaveLength(1);

    rerender(
      <AppShell hasUnread={false}>
        <p>page</p>
      </AppShell>,
    );
    expect(document.querySelector(DOT)).not.toBeInTheDocument();
    expect(link(/^Conversas$/)).toBeInTheDocument();
  });

  it("counts what waits behind an item, and draws nothing at zero", () => {
    useWideScreen();
    const { rerender } = renderWithProviders(
      <AppShell counts={{ aiActions: 3 }}>
        <p>page</p>
      </AppShell>,
      { initialEntries: ["/devices"] },
    );

    const item = link(/^Ações da IA, 3 pedidos esperando você$/);
    expect(item.querySelector(COUNT)).toHaveTextContent("3");
    expect(document.querySelectorAll(COUNT)).toHaveLength(1);

    rerender(
      <AppShell counts={{ aiActions: 120 }}>
        <p>page</p>
      </AppShell>,
    );
    expect(document.querySelector(COUNT)).toHaveTextContent("99+");

    rerender(
      <AppShell counts={{ aiActions: 1 }}>
        <p>page</p>
      </AppShell>,
    );
    expect(link(/^Ações da IA, 1 pedido esperando você$/)).toBeInTheDocument();

    rerender(
      <AppShell counts={{ aiActions: 0 }}>
        <p>page</p>
      </AppShell>,
    );
    expect(document.querySelector(COUNT)).not.toBeInTheDocument();
    expect(link(/^Ações da IA$/)).toBeInTheDocument();
  });

  it("is exactly the screen, with one scroll root for the page", () => {
    useWideScreen();
    const { container } = renderShell("/inbox");

    const shell = container.querySelector("[data-app-shell]");
    expect(shell).toHaveAttribute("data-layout", "wide");
    expect(shell).toHaveStyle({ height: "100dvh", overflow: "hidden" });
    expect(screen.getByRole("main")).toHaveAttribute("data-app-scroll");
    expect(screen.getByRole("main")).toHaveStyle({ overflowY: "auto" });
  });
});

describe("AppShell on a narrow screen", () => {
  it("drops the rail for the bottom navigation, with the account menu and no styleguide", async () => {
    const { container } = renderShell("/templates", true);

    expect(container.querySelector("[data-app-shell]")).toHaveAttribute(
      "data-layout",
      "narrow",
    );
    expect(
      screen.queryByRole("img", { name: "Pingo" }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
    expect(
      within(nav()).queryByRole("link", { name: "Styleguide" }),
    ).toBeNull();
    expect(link(/^Modelos$/)).toHaveAttribute("aria-current", "page");
    expect(link(/não lidas$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sua conta" })).toBeVisible();

    link(/^Modelos$/).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(link(/^Ações da IA$/)).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(link(/^Dispositivos$/)).toHaveFocus();
  });

  it("counts what waits on the bottom navigation too", () => {
    renderWithProviders(
      <AppShell counts={{ aiActions: 2 }}>
        <p>page</p>
      </AppShell>,
      { initialEntries: ["/templates"] },
    );

    expect(
      link(/^Ações da IA, 2 pedidos esperando você$/).querySelector(COUNT),
    ).toHaveTextContent("2");
  });
});
