import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "@/test/render";

const auth = vi.hoisted(() => ({
  state: {
    isAuthenticated: false,
    isLoading: false,
    user: null as {
      emailVerified: boolean;
      active?: { features: string[] };
    } | null,
  },
}));
vi.mock("@/modules/auth", async () => {
  const utils = await vi.importActual<
    typeof import("@/modules/auth/presentation/utils/postAuthDestination")
  >("@/modules/auth/presentation/utils/postAuthDestination");
  return { ...utils, useAuth: () => auth.state };
});

const { ProtectedRoute } = await import("./ProtectedRoute");
const { PublicOnlyRoute } = await import("./PublicOnlyRoute");

const CONSENT = "/oauth/consent?client_id=mcp_x&state=abc";

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
}

const renderApp = (entry: string | { pathname: string; state: unknown }) =>
  renderWithProviders(
    <Routes>
      <Route
        path="/sign-in"
        element={
          <PublicOnlyRoute>
            <Where />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/api/reference"
        element={
          <ProtectedRoute>
            <Where />
          </ProtectedRoute>
        }
      />
      <Route
        path="/oauth/consent"
        element={
          <ProtectedRoute>
            <Where />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Where />} />
    </Routes>,
    { initialEntries: [entry] },
  );

describe("route guards", () => {
  beforeEach(() => {
    auth.state = { isAuthenticated: false, isLoading: false, user: null };
  });

  it.each([
    { features: [], destination: "/settings" },
    { features: ["PUBLIC_API"], destination: "/api/reference" },
  ])(
    "checks API reference access for $features",
    ({ features, destination }) => {
      auth.state = {
        isAuthenticated: true,
        isLoading: false,
        user: { emailVerified: true, active: { features } },
      };
      renderApp("/api/reference");
      expect(screen.getByTestId("where")).toHaveTextContent(destination);
    },
  );

  it("a visit with no session goes to sign-in", () => {
    renderApp(CONSENT);
    expect(screen.getByTestId("where")).toHaveTextContent("/sign-in");
  });

  it("a session that starts at sign-in goes back to the page that asked for it, with its query string", () => {
    auth.state = {
      isAuthenticated: true,
      isLoading: false,
      user: { emailVerified: true },
    };
    renderApp({
      pathname: "/sign-in",
      state: {
        from: {
          pathname: "/oauth/consent",
          search: "?client_id=mcp_x&state=abc",
        },
      },
    });
    expect(screen.getByTestId("where")).toHaveTextContent(CONSENT);
  });

  it("with no page waiting, it goes where every sign-in goes", () => {
    auth.state = {
      isAuthenticated: true,
      isLoading: false,
      user: { emailVerified: true },
    };
    renderApp("/sign-in");
    expect(screen.getByTestId("where")).toHaveTextContent("/devices");
  });

  it("an e-mail still to confirm goes to its own step first", () => {
    auth.state = {
      isAuthenticated: true,
      isLoading: false,
      user: { emailVerified: false },
    };
    renderApp({
      pathname: "/sign-in",
      state: { from: { pathname: "/oauth/consent", search: "?x=1" } },
    });
    expect(screen.getByTestId("where")).toHaveTextContent("/verify-email");
  });

  it("a session opens the page", () => {
    auth.state = {
      isAuthenticated: true,
      isLoading: false,
      user: { emailVerified: true },
    };
    renderApp(CONSENT);
    expect(screen.getByTestId("where")).toHaveTextContent(CONSENT);
  });
});
