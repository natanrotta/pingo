import { useState } from "react";
import { Box, Flex, Stack, Text } from "@chakra-ui/react";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import {
  FiFile,
  FiFilm,
  FiHeart,
  FiImage,
  FiMessageCircle,
  FiMic,
  FiType,
} from "@/shared/components/icons";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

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

export default {
  id: "tabs",
  title: "Abas e seleção segmentada",
  group: "navegacao",
  components: ["PageTabs", "SegmentedControl"],
  description:
    "Navegação por abas, contagens, alertas e alternativas exclusivas.",
  rule: "Use abas para seções e a seleção segmentada para alterar um valor.",
  order: 103,
  Preview: Switches,
} satisfies CatalogEntry;
