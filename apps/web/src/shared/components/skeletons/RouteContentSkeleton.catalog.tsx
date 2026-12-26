import { useState } from "react";
import { Stack } from "@chakra-ui/react";
import type { CatalogEntry } from "../catalog/entry";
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

export default {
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
