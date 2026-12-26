import { test, expect } from "../../fixtures/auth.fixture";

test.describe("Event operations", () => {
  test("an admin can inspect event operations and search across views", async ({
    page,
  }) => {
    await page.goto("/settings?tab=webhooks");
    const open = page.getByRole("button", {
      name: /ver operação|show operations/i,
    });
    await expect(open).toBeVisible({ timeout: 15000 });
    await open.click();
    await expect(
      page.getByText(/^reservas vencidas$|^expired leases$/i),
    ).toBeVisible();

    // Empty views look alike. Record which requests actually carried the filter.
    const eventId = "evt_e2e_unknown";
    const searched = new Map<string, number>();
    page.on("response", (response) => {
      const url = new URL(response.url());
      const view = url.searchParams.get("view");
      if (
        view &&
        url.pathname.endsWith("/account-webhooks/operations") &&
        url.searchParams.get("eventId") === eventId
      ) {
        searched.set(view, response.status());
      }
    });

    const search = page.getByRole("textbox", {
      name: /id do evento ou da entrega|event or delivery id/i,
    });
    const empty = page.getByText(
      /nenhum registro encontrado|no records found/i,
    );
    await search.fill(eventId);
    await page.getByRole("button", { name: /^buscar$|^search$/i }).click();
    await expect(
      page.getByRole("button", { name: /^limpar$|^clear$/i }),
    ).toBeVisible();
    await expect(empty).toBeVisible();
    await expect.poll(() => searched.get("queue")).toBe(200);

    for (const [label, view] of [
      [/^tentativas$|^attempts$/i, "history"],
      [/^eventos$|^events$/i, "events"],
      [/^agentes$|^agents$/i, "works"],
      [/^entradas$|^inbox$/i, "inbox"],
      [/^alterações$|^changes$/i, "changes"],
    ] as const) {
      const button = page.getByRole("button", { name: label });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(search).toHaveValue(eventId);
      await expect(empty).toBeVisible();
      await expect.poll(() => searched.get(view)).toBe(200);
    }
  });

  // ── Negative path ──────────────────────────────────────────────────────
  test("operations require the active account and do not accept a tenant parameter", async ({
    request,
  }) => {
    const url = "/api/account-webhooks/operations?view=history";
    const denied = await request.get(url, {
      headers: { "X-Account-Id": "other-account" },
    });
    expect(denied.status()).toBe(403);
    const invalid = await request.get(url + "&accountId=other-account");
    expect(invalid.status()).toBe(422);
  });
});
