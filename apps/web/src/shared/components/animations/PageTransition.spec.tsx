import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/render";
import { PageTransition } from "./PageTransition";

function renderPages(pageOf?: (pathname: string) => string) {
  return renderWithProviders(
    <main data-app-scroll="">
      <Routes>
        <Route element={<PageTransition pageOf={pageOf} />}>
          <Route path="/a" element={<Link to="/b">to b</Link>} />
          <Route path="/b" element={<p>page b</p>} />
        </Route>
      </Routes>
    </main>,
    { initialEntries: ["/a"] },
  );
}

describe("PageTransition", () => {
  it("swaps the page at once and brings the scroll root back to the top", async () => {
    renderPages();
    const scrollRoot = screen.getByRole("main");
    scrollRoot.scrollTop = 300;

    await userEvent.click(screen.getByRole("link", { name: "to b" }));

    expect(screen.getByText("page b")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "to b" }),
    ).not.toBeInTheDocument();
    expect(scrollRoot.scrollTop).toBe(0);
  });

  it("keeps the page in place between pathnames that are one page", async () => {
    renderPages(() => "same");
    const scrollRoot = screen.getByRole("main");
    scrollRoot.scrollTop = 300;

    await userEvent.click(screen.getByRole("link", { name: "to b" }));

    expect(screen.getByText("page b")).toBeInTheDocument();
    expect(scrollRoot.scrollTop).toBe(300);
  });
});
