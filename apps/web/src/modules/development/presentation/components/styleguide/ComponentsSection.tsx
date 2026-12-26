import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import {
  Box,
  Button,
  Flex,
  HStack,
  SimpleGrid,
  Stack,
  Text,
  useDisclosure,
} from "@chakra-ui/react";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { AvatarGalleryModal } from "@/shared/components/ui/AvatarGalleryModal";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import { UserAvatar } from "@/shared/components/ui/UserAvatar";
import { UserAvatarGalleryModal } from "@/shared/components/ui/UserAvatarGalleryModal";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import { EmojiPicker } from "@/shared/components/ui/EmojiPicker";
import { AppDrawer } from "@/shared/components/ui/AppDrawer";
import { CopyField } from "@/shared/components/ui/CopyField";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import { CodeView } from "@/shared/components/ui/CodeView";
import { DayRangeCalendar } from "@/shared/components/ui/DayRangeCalendar";
import { DayRangeFilterMenu } from "@/shared/components/ui/DayRangeFilterMenu";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { RingProgress } from "@/shared/components/ui/RingProgress";
import { Stepper } from "@/shared/components/ui/Stepper";
import { Panel } from "@/shared/components/ui/Panel";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { Tag } from "@/shared/components/ui/Tag";
import { LanguageFlag } from "@/shared/components/ui/LanguageFlag";
import { Timeline } from "@/shared/components/ui/Timeline";
import { SecretField } from "@/shared/components/forms/SecretField";
import { NumberField } from "@/shared/components/forms/NumberField";
import { PhoneInput } from "@/shared/components/forms/PhoneInput";
import { ScheduleFields } from "@/shared/components/forms/ScheduleFields";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import { ChatListSkeleton } from "@/shared/components/skeletons/ChatListSkeleton";
import { rowMenuPlacement } from "@/shared/utils/menuPlacement";
import { defaultSchedule } from "@/shared/utils/scheduleInput";
import { FiCircleDot, FiCode, FiFile, FiFilm, FiHeart, FiImage, FiMessageCircle, FiMic, FiType } from "@/shared/components/icons";
import { StyleguideLabel } from "./StyleguideLabel";
import { StyleguideSection } from "./StyleguideSection";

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

/** The filters of a page header (`.srch` + `.fbtn`): a short search and a
 *  menu per facet, which names the choice in force. */
function HeaderFilters() {
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState("all");
  const [status, setStatus] = useState("off");
  const [days, setDays] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  return (
    <Stack gap={3}>
      <StyleguideLabel>Filtros do cabeçalho</StyleguideLabel>
      <Flex gap={2} wrap="wrap" align="center">
        <Flex w="240px">
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Buscar nome ou número"
            searchLabel="Buscar dispositivo"
          />
        </Flex>
        <FilterMenu
          label="Canal"
          icon={FiMessageCircle}
          value={channel}
          allValue="all"
          onChange={setChannel}
          options={[
            { value: "all", label: "Todos" },
            {
              value: "WHATSAPP",
              label: "WhatsApp",
              icon: <DeviceTypeIcon type="WHATSAPP" />,
            },
            {
              value: "INSTAGRAM",
              label: "Instagram",
              icon: <DeviceTypeIcon type="INSTAGRAM" />,
            },
          ]}
        />
        <FilterMenu
          label="Status"
          icon={FiCircleDot}
          value={status}
          allValue="all"
          onChange={setStatus}
          options={[
            { value: "all", label: "Todos" },
            { value: "on", tone: "success", label: "Conectados" },
            { value: "off", tone: "error", label: "Desconectados" },
          ]}
        />
        <DayRangeFilterMenu
          label="Enviado em"
          from={days.from}
          to={days.to}
          onChange={(from, to) =>
            setDays({ from: from || null, to: to || null })
          }
          onClear={() => setDays({ from: null, to: null })}
          dataCy="styleguide-day-range"
        />
      </Flex>
      <StyleguideLabel>Período (dentro de um menu de filtro)</StyleguideLabel>
      <Box
        w="280px"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="lg"
        pt="2"
      >
        <DayRangeCalendar
          from={days.from}
          to={days.to}
          onChange={(from, to) =>
            setDays({ from: from || null, to: to || null })
          }
          ariaLabel="Período"
        />
      </Box>
    </Stack>
  );
}

function PillsAndTags() {
  const [tags, setTags] = useState(["Oficial", "QR", "Instagram"]);
  return (
    <Stack gap={3}>
      <StyleguideLabel>Pílulas, tags e contadores</StyleguideLabel>
      <Flex gap={2} wrap="wrap" align="center">
        <StatusBadge status="success" label="Conectado" isLive />
        <StatusBadge status="info" label="Pareando" isPending />
        <StatusBadge status="scheduled" label="Agendada" />
        <StatusBadge status="warning" label="Atenção (violeta)" />
        <StatusBadge status="error" label="Falhou" />
        <StatusBadge status="neutral" label="Sem ponto" hideDot />
      </Flex>
      <Flex gap={2} wrap="wrap" align="center">
        {tags.map((tag) => (
          <Tag
            key={tag}
            onRemove={() =>
              setTags((current) => current.filter((item) => item !== tag))
            }
          >
            {tag}
          </Tag>
        ))}
        <Tag icon={<FiCode />}>sem remoção</Tag>
        <CountBadge count={3} />
        <CountBadge count={128} />
        <CountBadge count={12} variant="subtle" />
      </Flex>
    </Stack>
  );
}

/** Who a conversation is with: initials, a group, no name, both sizes, the
 *  channel's seal; and the list's skeleton. */
function ChatAvatars() {
  return (
    <Stack gap={3}>
      <StyleguideLabel>Avatar de conversa e esqueleto da lista</StyleguideLabel>
      <Flex gap={4} wrap="wrap" align="center">
        <ChatAvatar name="Ana Souza" channel="WHATSAPP" />
        <ChatAvatar
          name="Bruno Lima"
          channel="WHATSAPP_OFFICIAL"
          channelLabel="API oficial · Vendas"
        />
        <ChatAvatar name="loja.centro" channel="INSTAGRAM" />
        <ChatAvatar name="Família" isGroup channel="WHATSAPP" />
        <ChatAvatar name={null} channel="WHATSAPP_OFFICIAL" />
        <ChatAvatar name="Ana Souza" size="sm" />
        <ChatAvatar name="Família" isGroup size="sm" />
        <ChatAvatar name="Ana Souza" size="lg" channel="INSTAGRAM" />
        <ChatAvatar name="Ana Souza" avatarRef="avatar-09" channel="WHATSAPP" />
        <ChatAvatar
          name="Clara"
          avatarRef="avatar-14"
          size="lg"
          channel="WHATSAPP_OFFICIAL"
        />
        <ChatAvatar
          name="Família"
          isGroup
          groupSeed="grupo-familia"
          channel="WHATSAPP"
        />
        <ChatAvatar name="Vendas" isGroup groupSeed="grupo-vendas" size="lg" />
        <ChatAvatar name="Vendas" isGroup groupSeed="grupo-vendas" size="sm" />
      </Flex>
      <AvatarGalleryPreview />
      <Panel title="Carregando conversas">
        <ChatListSkeleton rows={3} />
      </Panel>
    </Stack>
  );
}

/** The gallery of a contact's illustrations, and the user's own avatars:
 *  another style, so a person never looks like a contact or an agent. */
function AvatarGalleryPreview() {
  const [open, setOpen] = useState<"contact" | "user" | null>(null);
  const [contactRef, setContactRef] = useState<string>("avatar-09");
  const [userRef, setUserRef] = useState<string>("user-14");
  const close = () => setOpen(null);
  return (
    <Flex gap={3} align="center" wrap="wrap">
      <ChatAvatar name="Ana Souza" avatarRef={contactRef} />
      <Button size="sm" variant="outline" onClick={() => setOpen("contact")}>
        Escolher avatar
      </Button>
      <AvatarGalleryModal
        isOpen={open === "contact"}
        onClose={close}
        selectedRef={contactRef}
        onSelect={setContactRef}
      />
      <UserAvatar avatarRef={userRef} size={36} />
      <UserAvatar avatarRef="user-03" size={24} />
      <UserAvatar size={36} />
      <Button size="sm" variant="outline" onClick={() => setOpen("user")}>
        Trocar avatar (usuário)
      </Button>
      <UserAvatarGalleryModal
        isOpen={open === "user"}
        onClose={close}
        selectedRef={userRef}
        onSelect={setUserRef}
      />
    </Flex>
  );
}

/** The emoji button of a composer: a grid of common emojis, by keyboard
 *  too; and how it looks disabled. */
function EmojiPickers() {
  const [picked, setPicked] = useState("");
  return (
    <Stack gap={3}>
      <StyleguideLabel>Seletor de emoji</StyleguideLabel>
      <Flex gap={3} align="center">
        <EmojiPicker
          label="Emoji"
          onSelect={(emoji) => setPicked(picked + emoji)}
        />
        <EmojiPicker
          label="Emoji (desativado)"
          onSelect={() => undefined}
          isDisabled
        />
        <Text fontSize="sm" color="text.secondary" minH="5">
          {picked}
        </Text>
      </Flex>
    </Stack>
  );
}

function Switches() {
  const [mode, setMode] = useState<"reply" | "comment" | "note">("reply");
  const [range, setRange] = useState<"7d" | "30d" | "90d">("7d");
  const [kind, setKind] = useState("text");
  const [size, setSize] = useState("md");
  const [tab, setTab] = useState("overview");
  return (
    <Stack gap={4}>
      <StyleguideLabel>Controle segmentado e abas</StyleguideLabel>
      <Flex gap={3} wrap="wrap" align="center">
        <SegmentedControl
          ariaLabel="Modo de resposta"
          value={mode}
          onChange={setMode}
          options={[
            { value: "reply", label: "Resposta", icon: <FiMessageCircle /> },
            { value: "comment", label: "Comentário" },
            { value: "note", label: "Nota", disabled: true },
          ]}
        />
        <SegmentedControl
          ariaLabel="Período"
          value={range}
          onChange={setRange}
          options={[
            { value: "7d", label: "7 dias" },
            { value: "30d", label: "30 dias" },
            { value: "90d", label: "90 dias" },
          ]}
        />
      </Flex>
      <Box maxW="352px">
        <SegmentedControl
          variant="grid"
          ariaLabel="Tipo de envio"
          value={kind}
          onChange={setKind}
          options={[
            { value: "text", label: "Texto", icon: <FiType /> },
            { value: "image", label: "Imagem", icon: <FiImage /> },
            { value: "audio", label: "Áudio", icon: <FiMic /> },
            { value: "video", label: "Vídeo", icon: <FiFilm /> },
            { value: "document", label: "Documento", icon: <FiFile /> },
            {
              value: "heart",
              label: "Coração",
              icon: <FiHeart />,
              disabled: true,
            },
          ]}
        />
      </Box>
      <SegmentedControl
        variant="card"
        ariaLabel="Tamanho do texto"
        value={size}
        onChange={setSize}
        options={[
          {
            value: "sm",
            label: "Pequeno",
            description: "Mais conteúdo na tela",
          },
          { value: "md", label: "Médio", description: "Recomendado" },
          {
            value: "lg",
            label: "Grande",
            description: "Leitura mais confortável",
          },
        ]}
      />
      <PageTabs
        ariaLabel="Seções do dispositivo"
        value={tab}
        onChange={setTab}
        px={0}
        items={[
          { value: "overview", label: "Visão geral" },
          { value: "logs", label: "Registros", count: 24 },
          {
            value: "webhooks",
            label: "Webhooks",
            hasAlert: true,
            alertLabel: "Um webhook falhou",
          },
          {
            value: "settings",
            label: "Ajustes",
            disabled: true,
          },
        ]}
      >
        <Text color="text.secondary" pt={3}>
          Conteúdo da aba “{tab}”.
        </Text>
      </PageTabs>
    </Stack>
  );
}

function FieldsAndValues() {
  const [secret, setSecret] = useState("whsec_9f2c41aa07d3");
  const [count, setCount] = useState(3);
  const [phone, setPhone] = useState({ country: "BR", number: "" });
  const [schedule, setSchedule] = useState(defaultSchedule);
  return (
    <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
      <Stack gap={3}>
        <CopyField
          label="URL do webhook"
          value="https://api.pingo.dev/webhooks/abc123"
          copyLabel="Copiar URL"
        />
        <Flex gap={2} align="center">
          <StyleguideLabel>Em uma linha:</StyleguideLabel>
          <CopyField
            size="sm"
            value="pgo_ab12cd34"
            displayValue="pgo_ab12…cd34"
            copyLabel="Copiar token"
          />
        </Flex>
      </Stack>
      <Stack gap={3}>
        <SecretField
          label="Segredo do webhook"
          value={secret}
          onChange={setSecret}
          helperText="Assina cada envio."
        />
        <NumberField
          label="Tentativas (passo numérico)"
          value={count}
          onChange={setCount}
          min={0}
          max={10}
        />
      </Stack>
      <Stack gap={3}>
        <StyleguideLabel>Telefone com o país</StyleguideLabel>
        <PhoneInput label="Telefone" {...phone} onChange={setPhone} />
      </Stack>
      <Stack gap={3}>
        <StyleguideLabel>Data e hora de um agendamento</StyleguideLabel>
        <ScheduleFields
          value={schedule}
          onChange={setSchedule}
          dataCy="styleguide-schedule"
        />
      </Stack>
      <Stack gap={3}>
        <StyleguideLabel>Com o erro no lugar da ajuda</StyleguideLabel>
        <ScheduleFields
          value={schedule}
          onChange={setSchedule}
          error="Agende para daqui a pelo menos 5 minutos."
          dataCy="styleguide-schedule-error"
        />
      </Stack>
    </SimpleGrid>
  );
}

/**
 * The base components of the prototype that the first sections do not show:
 * pill, tag, counter, segmented control, tabs, panel, table with a fixed
 * header, copy and secret fields, the numeric stepper, the drawer and the
 * table skeleton.
 */
/** Progress: the ring of a campaign in each tone, the bar of a quota, the
 *  steps of a flow in a modal. */
function Progress() {
  const [step, setStep] = useState(1);
  return (
    <Stack gap={3}>
      <StyleguideLabel>Progresso: anel, barra e etapas</StyleguideLabel>
      <Flex gap={4} wrap="wrap" align="center">
        <RingProgress value={0} tone="neutral" ariaLabel="Rascunho" />
        <RingProgress value={0.4} tone="info" ariaLabel="Enviando" />
        <RingProgress value={0.6} tone="warning" ariaLabel="Pausada" />
        <RingProgress value={1} tone="success" ariaLabel="Concluída" />
        <RingProgress value={0.3} tone="error" ariaLabel="Cancelada" />
        <Box w="120px">
          <ProgressBar value={0.37} tone="success" ariaLabel="Cota de hoje" />
        </Box>
        <Box w="120px">
          <ProgressBar value={0.6} ariaLabel="Envio" />
        </Box>
      </Flex>
      <Stepper
        steps={["Configuração", "Contatos", "Resumo"]}
        current={step}
        ariaLabel="Etapas"
        onStepClick={setStep}
      />
      <Flex gap={2}>
        <Button
          size="xs"
          variant="outline"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          Voltar
        </Button>
        <Button
          size="xs"
          variant="outline"
          onClick={() => setStep((s) => Math.min(2, s + 1))}
        >
          Continuar
        </Button>
      </Flex>
    </Stack>
  );
}

function Code() {
  const [html, setHtml] = useState(
    "<table>\n  <tr>\n    <td>Oi!</td>\n  </tr>\n</table>",
  );
  return (
    <Stack gap={3}>
      <StyleguideLabel>Código com numeração de linhas</StyleguideLabel>
      <Box maxW="560px">
        <CodeView
          value={html}
          onChange={setHtml}
          ariaLabel="HTML"
          minH="160px"
        />
      </Box>
    </Stack>
  );
}

/** Fixed days around now, so "Hoje" and "Ontem" always show. */
const NOW = Date.now();
const HOUR = 3_600_000;
const TIMELINE_ITEMS = [
  { id: "t1", at: new Date(NOW - HOUR).toISOString(), content: "Moveu para Proposta", meta: "Demo User" },
  { id: "t2", at: new Date(NOW - 26 * HOUR).toISOString(), content: "Criou o negócio", meta: "SDR Bot", tone: "status.info.fg" },
  { id: "t3", at: new Date(NOW - 80 * HOUR).toISOString(), content: "Importado de uma planilha" },
];

function TimelineAndFlags() {
  return (
    <Stack gap={3}>
      <StyleguideLabel>Linha do tempo e bandeiras de idioma</StyleguideLabel>
      <Box maxW="480px">
        <Timeline items={TIMELINE_ITEMS} />
      </Box>
      <HStack gap={3}>
        {["pt-BR", "en", "es"].map((language) => (
          <HStack key={language} gap={1.5}>
            <LanguageFlag language={language} />
            <Text fontSize="sm">{language}</Text>
          </HStack>
        ))}
      </HStack>
    </Stack>
  );
}

const MORE_DEVICES = Array.from({ length: 150 }, (_, index) => {
  const sample = DEVICES[index % DEVICES.length]!;
  return {
    ...sample,
    id: String(index + 4),
    name: sample.name + " " + (index + 4),
  };
});

const RECOVERED_DEVICES = [...DEVICES, ...MORE_DEVICES];

export function ComponentsSection() {
  const { t } = useTranslation("common");
  const [recovered, setRecovered] = useState(false);
  const drawer = useDisclosure();
  const [selected, setSelected] = useState<string | null>("1");

  return (
    <StyleguideSection id="components" title="Componentes base">
      <Stack gap={8}>
        <PillsAndTags />
        <ChatAvatars />
        <EmojiPickers />
        <Switches />
        <FieldsAndValues />
        <HeaderFilters />
        <Progress />
        <Code />
        <TimelineAndFlags />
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
    </StyleguideSection>
  );
}
