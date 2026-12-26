import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import {
  Box,
  Button,
  Flex,
  SimpleGrid,
  Stack,
  Text,
  useDisclosure,
} from "@chakra-ui/react";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import { AppDrawer } from "@/shared/components/ui/AppDrawer";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import { rowMenuPlacement } from "@/shared/utils/menuPlacement";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

interface DemoDevice {
  id: string;
  name: string;
  type: "WHATSAPP" | "WHATSAPP_OFFICIAL" | "INSTAGRAM";
  status: "success" | "warning" | "error";
  statusLabel: string;
  sent: number;
}

const DEVICES: DemoDevice[] = [
  {
    id: "1",
    name: "Atendimento",
    type: "WHATSAPP_OFFICIAL",
    status: "success",
    statusLabel: "Conectado",
    sent: 1284,
  },
  {
    id: "2",
    name: "Vendas",
    type: "WHATSAPP",
    status: "warning",
    statusLabel: "Reconectar",
    sent: 312,
  },
  {
    id: "3",
    name: "@cuidda",
    type: "INSTAGRAM",
    status: "error",
    statusLabel: "Desconectado",
    sent: 0,
  },
];

const COLUMNS: DataTableColumn<DemoDevice>[] = [
  {
    key: "name",
    header: "Dispositivo",
    width: "minmax(0, 2fr)",
    render: (row) => (
      <Flex align="center" gap={2.5} minW={0}>
        <DeviceTypeIcon type={row.type} />
        <Text truncate fontWeight="500">
          {row.name}
        </Text>
      </Flex>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <StatusBadge status={row.status} label={row.statusLabel} />
    ),
  },
  {
    key: "sent",
    header: "Enviadas",
    align: "end",
    width: "100px",
    render: (row) => (
      <Text textStyle="numeric">{row.sent.toLocaleString("pt-BR")}</Text>
    ),
  },
];

const GROUPS = [
  {
    key: "WHATSAPP",
    label: "WhatsApp",
    icon: <DeviceTypeIcon type="WHATSAPP" boxSize={3.5} />,
    rows: [...DEVICES, ...DEVICES].map((device, index) => ({
      ...device,
      id: `wa-${index}`,
    })),
  },
  {
    key: "INSTAGRAM",
    label: "Instagram",
    icon: <DeviceTypeIcon type="INSTAGRAM" boxSize={3.5} />,
    rows: DEVICES.slice(2),
  },
];

const MORE_DEVICES = Array.from({ length: 150 }, (_, index) => {
  const sample = DEVICES[index % DEVICES.length]!;
  return {
    ...sample,
    id: String(index + 4),
    name: sample.name + " " + (index + 4),
  };
});

const RECOVERED_DEVICES = [...DEVICES, ...MORE_DEVICES];

function Tables() {
  const { t } = useTranslation("common");
  const [recovered, setRecovered] = useState(false);
  const drawer = useDisclosure();
  const [selected, setSelected] = useState<string | null>("1");

  return (
    <>
      <Stack gap={3}>
        <StyleguideLabel>
          Painel com tabela (cabeçalho fixo) e esqueleto
        </StyleguideLabel>
        <SimpleGrid columns={{ base: 1, lg: 2 }} gap={4}>
          <Panel
            title="Dispositivos"
            description="Os números e contas conectados."
            actions={
              <Button size="xs" variant="outline" onClick={drawer.onOpen}>
                Abrir gaveta
              </Button>
            }
          >
            <DataTable
              ariaLabel="Dispositivos"
              columns={COLUMNS}
              rows={recovered ? RECOVERED_DEVICES : DEVICES}
              getRowId={(row) => row.id}
              selectedId={selected}
              onRowClick={(row) => setSelected(row.id)}
              footer={
                recovered ? undefined : (
                  <Box textAlign="center" py="2">
                    <Text role="status" fontSize="xs" color="text.muted">
                      {t("errors.loadError")}
                    </Text>
                    <LoadMoreFooter
                      failed
                      isLoading={false}
                      onLoadMore={() => setRecovered(true)}
                    />
                  </Box>
                )
              }
            />
          </Panel>
          <Panel title="Carregando">
            <TableSkeleton rows={3} />
          </Panel>
        </SimpleGrid>
        <Panel title="Por tipo, com menu por linha">
          <DataTable
            ariaLabel="Dispositivos por tipo"
            columns={COLUMNS}
            rows={DEVICES}
            getRowId={(row) => row.id}
            rowHeight="64px"
            groups={GROUPS}
            renderRowActions={(row) => {
              const run = GROUPS.find((group) => group.rows.includes(row));
              const rows = run?.rows ?? [];
              return (
                <ActionMenu
                  triggerLabel={`Ações de ${row.name}`}
                  // The last two rows of a run open upward.
                  placement={rowMenuPlacement(rows.indexOf(row), rows.length)}
                  items={[
                    { label: "Editar", onClick: () => undefined },
                    {
                      label: "Excluir",
                      onClick: () => undefined,
                      isDanger: true,
                    },
                  ]}
                />
              );
            }}
          />
        </Panel>
        <Panel title="Vazio">
          <DataTable
            ariaLabel="Sem itens"
            columns={COLUMNS}
            rows={[]}
            getRowId={(row) => row.id}
            empty={
              <EmptyState
                title="Nenhum dispositivo"
                description="Conecte o primeiro número."
                size="sm"
              />
            }
          />
        </Panel>
      </Stack>
      <AppDrawer
        isOpen={drawer.open}
        onClose={drawer.onClose}
        title="Detalhes"
        footer={
          <Button size="sm" variant="outline" onClick={drawer.onClose}>
            Fechar
          </Button>
        }
      >
        <Text color="text.secondary">
          Uma gaveta à direita, com fundo escurecido e foco preso.
        </Text>
      </AppDrawer>
    </>
  );
}

function DeviceTable({
  rows,
  grouped = false,
  volume = false,
}: {
  rows: number;
  grouped?: boolean;
  volume?: boolean;
}) {
  const devices = RECOVERED_DEVICES.slice(0, rows);
  const groups = grouped
    ? GROUPS.map((group) => ({
        ...group,
        rows: devices.filter((device) => device.type.startsWith(group.key)),
      })).filter((group) => group.rows.length)
    : undefined;
  return (
    <Box h="16rem">
      <DataTable
        columns={COLUMNS}
        rows={devices}
        getRowId={(row) => row.id}
        ariaLabel="Dispositivos"
        groups={groups}
        virtualize={volume}
        empty={
          <EmptyState
            title="Nenhum dispositivo"
            description="Adicione um número para começar."
            size="sm"
          />
        }
      />
    </Box>
  );
}
const TableExample = editable(
  DeviceTable,
  {
    rows: { min: 0, max: RECOVERED_DEVICES.length },
    grouped: false,
    volume: false,
  },
  { scenario: true },
);

export default {
  preview: "block",
  example: sample("DataTable · props", () => (
    <TableExample rows={DEVICES.length} />
  )),
  variants: [
    sample("Agrupada", () => <TableExample grouped rows={DEVICES.length} />),
    sample("Lista virtual", () => (
      <TableExample volume rows={RECOVERED_DEVICES.length} />
    )),
  ],
  states: [sample("Sem dados", () => <TableExample rows={0} />)],
  id: "table",
  title: "Tabelas e painéis",
  group: "dados",
  components: [
    "DataTable",
    "Panel",
    "LoadMoreFooter",
    "LoadMoreButton",
    "TableSkeleton",
    "AppDrawer",
  ],
  description:
    "Linhas selecionáveis e agrupadas, ações, paginação e gaveta de detalhes.",
  rule: "Defina uma chave estável por linha e mantenha a tabela visível se só a próxima página falhar.",
  order: 109,
  Preview: Tables,
} satisfies CatalogEntry;
