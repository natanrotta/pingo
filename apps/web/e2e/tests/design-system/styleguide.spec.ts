import { test, expect } from "../../fixtures/auth.fixture";

test("explores the Pingo catalog and loads the usage index and source on demand", async ({
  page,
}) => {
  await page.goto("/devices");
  await page.getByTestId("nav-styleguide").click();
  await expect(
    page.getByRole("heading", { name: "Botão", level: 1 }),
  ).toBeVisible();
  await page.keyboard.press("/");
  const search = page.getByPlaceholder("Buscar na biblioteca");
  await expect(search).toBeFocused();
  await search.fill("statusbadge");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/feedback\/status-badge$/);
  await page.getByLabel("label", { exact: true }).fill("Disponível");
  await expect(
    page.getByText("Disponível", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Comparar" }).click();
  await expect(page.getByText("Disponível", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Testar Sem ponto" }).click();
  await expect(page.getByLabel("label", { exact: true })).toHaveValue(
    "Rascunho",
  );
  await page.getByRole("tab", { name: "Uso" }).click();
  await expect(page.getByText("devices", { exact: true })).toBeVisible();
  await expect(page.getByText("development", { exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Código" }).click();
  await expect(page.getByText(/const statusBadgeCatalog/)).toBeVisible();
});

test("opens the mobile library, filters tokens and closes the drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dev/styleguide");
  await page.getByRole("button", { name: "Biblioteca" }).click();
  const search = page.getByPlaceholder("Buscar na biblioteca");
  await search.fill("fundamentos cores");
  await page.getByRole("link", { name: "Cores", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByPlaceholder("Filtrar tokens").fill("chat.out");
  await expect(page.getByText("chat.out", { exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toBeInViewport();
});

for (const mobile of [false, true]) {
  test(`the ${mobile ? "drawer" : "sidebar"} logo returns to the app`, async ({
    page,
  }) => {
    // The mark floats continuously under normal motion.
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dev/styleguide/actions/copy-button");
    if (mobile) await page.getByRole("button", { name: "Biblioteca" }).click();
    const logo = page
      .getByRole("link", { name: "Voltar ao Pingo" })
      .filter({ hasText: "Pingo" });
    await expect(logo).toHaveAttribute("href", "/");
    if (mobile) await logo.locator("img").click();
    else await logo.getByText("Pingo", { exact: true }).click();
    await expect(page).toHaveURL(/\/devices$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dispositivos" }),
    ).toBeVisible();
  });
}
