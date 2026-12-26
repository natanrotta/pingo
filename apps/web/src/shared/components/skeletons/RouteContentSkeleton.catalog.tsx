import { useState } from "react";
import { Stack } from "@chakra-ui/react";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";
import { DetailPageGuard } from "../ui/DetailPageGuard";
import { GlobalErrorBoundary } from "../ui/GlobalErrorBoundary";
import { RouteErrorBoundary } from "../ui/RouteErrorBoundary";
import { SegmentedControl } from "../ui/SegmentedControl";
import { RouteContentSkeleton } from "./RouteContentSkeleton";

function Loading() {
  const [state, setState] = useState("loading");
  return (
    <GlobalErrorBoundary>
      <RouteErrorBoundary>
        <Stack gap="4">
          <SegmentedControl
            ariaLabel="Estado da página"
            value={state}
            onChange={setState}
            options={[
              { value: "loading", label: "Rota" },
              { value: "detail", label: "Detalhe" },
              { value: "missing", label: "Ausente" },
              { value: "error", label: "Erro" },
            ]}
          />
          {state === "loading" ? (
            <RouteContentSkeleton />
          ) : (
            <DetailPageGuard
              isLoading={state === "detail"}
              error={state === "error"}
              entity={null}
            >
              {null}
            </DetailPageGuard>
          )}
        </Stack>
      </RouteErrorBoundary>
    </GlobalErrorBoundary>
  );
}

function RouteState({ state }: { state: string }) {
  return state === "loading" ? (
    <RouteContentSkeleton />
  ) : (
    <DetailPageGuard
      isLoading={state === "detail"}
      error={state === "error"}
      entity={null}
    >
      {null}
    </DetailPageGuard>
  );
}
const PageExample = editable(
  RouteState,
  { state: ["loading", "detail", "missing", "error"] },
  { scenario: true },
);

export default {
  preview: "block",
  example: sample("Carregamento da rota", () => (
    <PageExample state="loading" />
  )),
  variants: [sample("Detalhe", () => <PageExample state="detail" />)],
  states: [
    sample("Ausente", () => <PageExample state="missing" />),
    sample("Falha", () => <PageExample state="error" />),
  ],
  id: "skeletons",
  title: "Estados da página",
  group: "feedback",
  order: 180,
  components: [
    "DelayedSkeleton",
    "DetailPageSkeleton",
    "RouteContentSkeleton",
    "DetailPageGuard",
    "GlobalErrorBoundary",
    "RouteErrorBoundary",
  ],
  description:
    "Transição entre carregamento de rota, detalhe, ausência e falha.",
  rule: "Use o esqueleto correspondente à página. Reserve os limites de erro para falhas de renderização.",
  Preview: Loading,
} satisfies CatalogEntry;
