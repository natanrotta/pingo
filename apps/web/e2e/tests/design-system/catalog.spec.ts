import { test, expect } from "../../fixtures/auth.fixture";

test("finds an example, edits it, compares themes and reads actual module usage and source", async ({
  page,
}) => {
  await page.goto("/devices");
  const guide = page.getByRole("link", { name: "Style guide" });
  await expect(guide).toHaveText("DEV");
  await guide.click();
  await expect(page).toHaveURL(/\/dev\/styleguide$/);
  await expect(guide).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Explorar catálogo" }).click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("textbox", { name: "Buscar componente" });
  await search.fill("naoexiste");
  await expect(dialog.getByRole("status")).toHaveText(
    "Nenhum componente encontrado.",
  );
  await search.fill("botoes");
  await dialog.getByRole("link", { name: "Botões" }).click();
  await expect(page).toHaveURL(/\/dev\/styleguide\/acoes\/buttons$/);
  await expect(guide).toHaveAttribute("aria-current", "page");
  const main = page.getByRole("region", { name: "Documentação do componente" });
  await main.getByLabel("Texto do botão").fill("Criar contato");
  await expect(
    main.getByRole("button", { name: "Criar contato" }),
  ).toBeVisible();
  await main.getByRole("button", { name: "Reiniciar" }).click();
  await expect(main.getByLabel("Texto do botão")).toHaveValue("Salvar");
  await main.getByRole("tab", { name: "Comparar" }).click();
  for (const name of ["Claro", "Escuro"])
    await expect(main.getByRole("heading", { name })).toBeVisible();
  await main.getByRole("tab", { name: "Uso" }).click();
  await expect(main.getByText(/contacts/)).toBeVisible();
  await main.getByRole("tab", { name: "Código" }).click();
  await expect(
    main.getByRole("button", { name: "Copiar código" }),
  ).toBeVisible();
  await expect(main.locator("pre")).toContainText("buttonRecipe");
});

test("uses the catalog drawer at phone width and recovers from an invalid link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/devices");
  const guide = page.getByRole("link", { name: "Style guide" });
  await guide.click();
  await expect(page).toHaveURL(/\/dev\/styleguide$/);
  await page.getByRole("button", { name: "Explorar catálogo" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Botões" }).click();
  await expect(guide).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Catálogo", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Buscar componente" })
    .fill("StatusBadge");
  await dialog.getByRole("link", { name: "Status, tags e contadores" }).click();
  await expect(
    page.getByRole("heading", { name: "Status, tags e contadores" }),
  ).toBeVisible();
  await expect(dialog).toBeHidden();
  await page.goto("/dev/styleguide/acoes/inexistente");
  await expect(page).toHaveURL(/\/dev\/styleguide$/);
});

test("keeps the last rail link reachable by keyboard on short screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 480 });
  await page.goto("/devices");
  await page.getByTestId("nav-devices").focus();
  await page.keyboard.press("End");
  const guide = page.getByRole("link", { name: "Style guide" });
  await expect(guide).toBeFocused();
  await expect(guide).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("user-menu-trigger")).toBeInViewport({
    ratio: 1,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dev\/styleguide$/);
});
