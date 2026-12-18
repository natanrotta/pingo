// Isolated production component. No router, authentication, API or app startup.
import { createRoot } from "react-dom/client";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "@/app/theme";
import { DataTable } from "@/shared/components/ui/DataTable";

const heap = () => {
  window.gc?.();
  return performance.memory?.usedJSHeapSize ?? null;
};
async function waitFor(check) {
  const start = performance.now();
  while (!check()) {
    if (performance.now() - start > 4000)
      throw new Error("Table did not settle");
    await new Promise(requestAnimationFrame);
  }
  await new Promise(requestAnimationFrame);
}
async function sample() {
  const size = Number(location.hash.slice(1));

  const before = heap();
  let chosen = null;
  const rows = Array.from({ length: size }, (_, id) => ({
    id: String(id),
    name: "Contato " + id,
  }));
  const root = createRoot(document.getElementById("root"));
  root.render(
    <ChakraProvider value={system}>
      <DataTable
        ariaLabel="Contatos"
        rows={rows}
        columns={[{ header: "Nome", key: "name", render: (r) => r.name }]}
        getRowId={(r) => r.id}
        onRowClick={(r) => {
          chosen = r.id;
        }}
      />
    </ChakraProvider>,
  );
  await waitFor(() => document.querySelector('[aria-rowindex="2"]'));
  const table = document.querySelector('[role="table"]');
  const mounted = () => table.querySelectorAll('[data-cy="data-table-row"]');
  const initial = mounted().length;
  const first = mounted()[0];
  first.focus();
  first.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  const keyboard = document.activeElement === first && chosen === "0";
  const indexed =
    table.getAttribute("aria-rowcount") === String(size + 1) &&
    first.getAttribute("aria-rowindex") === "2" &&
    table.getAttribute("aria-label") === "Contatos";
  const loaded = heap();
  table.scrollTop = table.scrollHeight;
  await waitFor(() =>
    table.querySelector('[aria-rowindex="' + (size + 1) + '"]'),
  );
  const end = mounted().length;
  const last = Array.from(mounted()).at(-1)?.getAttribute("aria-rowindex");
  const bottom = Array.from(mounted()).at(-1);
  bottom.focus();
  bottom.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", bubbles: true }),
  );
  const space = chosen === String(size - 1);
  const scrolled = heap();
  root.unmount();

  return {
    size,
    initial,
    end,
    keyboard,
    space,
    indexed,
    last,
    before,
    loaded,
    scrolled,
    ok:
      space &&
      loaded > 0 &&
      keyboard &&
      indexed &&
      last === String(size + 1) &&
      initial < 50 &&
      end < 50 &&
      !document.querySelector('[role="table"]'),
  };
}
sample()
  .catch((e) => ({ error: String(e) }))
  .then(async (result) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    result.after = heap();
    fetch("/measurement", { method: "POST", body: JSON.stringify(result) });
  });
