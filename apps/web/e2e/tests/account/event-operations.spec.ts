import { test, expect } from "../../fixtures/auth.fixture";

test("an admin can inspect event operations and search across views", async ({
  page,
}) => {
  await page.goto("/settings?tab=webhooks");
  const open = page.getByRole("button", { name: "Ver operação" });
  await expect(open).toBeVisible({ timeout: 15000 });
  await open.click();
  await expect(
    page.getByText("Reservas vencidas", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "ID do evento ou da entrega" })
    .fill("evt_e2e_unknown");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByText("Nenhum registro encontrado.")).toBeVisible();
  for (const [label, view] of [
    ["Tentativas", "history"],
    ["Eventos", "events"],
    ["Agentes", "works"],
    ["Entradas", "inbox"],
    ["Alterações", "changes"],
  ] as const) {
    const loaded = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname.endsWith("/account-webhooks/operations") &&
        url.searchParams.get("view") === view &&
        url.searchParams.get("eventId") === "evt_e2e_unknown"
      );
    });
    await page.getByRole("button", { name: label, exact: true }).click();
    expect((await loaded).status()).toBe(200);
    await expect(page.getByText("Nenhum registro encontrado.")).toBeVisible();
  }
});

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
