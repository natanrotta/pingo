import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { LoadMoreFooter as BaseLoadMoreFooter } from "./LoadMoreFooter";

const LoadMoreFooter = editable(BaseLoadMoreFooter, {
  failed: false,
  isLoading: false,
});

function Example() {
  const [done, setDone] = useState(false);
  return (
    <>
      {done && <output>Mais 20 itens carregados</output>}
      <div hidden={done}>
        <LoadMoreFooter
          failed
          isLoading={false}
          onLoadMore={() => setDone(true)}
        />
      </div>
    </>
  );
}

export const loadMoreFooterCatalog = defineCatalogEntry({
  id: "load-more-footer",
  name: "Mais resultados",
  group: "feedback",
  components: ["LoadMoreFooter"],
  description:
    "Sinaliza a próxima página ou permite repetir uma carga que falhou.",
  example: { name: "LoadMoreFooter · props", render: () => <Example /> },
  variants: [],
  states: [
    {
      name: "Carregando",
      render: () => (
        <LoadMoreFooter isLoading failed={false} onLoadMore={() => undefined} />
      ),
    },
  ],
  rules: { do: ["Preserve os itens já carregados quando ocorrer um erro."] },
});
