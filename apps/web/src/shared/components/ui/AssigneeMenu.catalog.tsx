import { useState } from "react";
import { Box, Flex, Stack } from "@chakra-ui/react";
import {
  AGENT_COLOR_COUNT,
  type AgentRefDTO,
  type AssigneeDTO,
} from "@pingo/shared-types";
import { NavCount } from "@/shared/components/layout/NavCount";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { AgentBanner } from "@/shared/components/ui/AgentBanner";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import {
  AssigneeMenu,
  type AssigneeTarget,
} from "@/shared/components/ui/AssigneeMenu";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

const AGENTS: AgentRefDTO[] = [
  { id: "a1", name: "SDR Bot", color: 0 },
  { id: "a2", name: "Follow-up", color: 3 },
  { id: "a3", name: "Atendimento", color: 6 },
];
const AGENT_COLORS = Array.from({ length: AGENT_COLOR_COUNT }, (_, i) => i);
const NAV_COUNTS = [1, 12, 120];
const noop = () => undefined;
const USER_AVATAR = "user-14";

const assigneeOf = (target: AssigneeTarget): AssigneeDTO | null => {
  if (target === null) return null;
  if (target.type === "user") {
    return { type: "user", id: "u1", name: "Você", avatarRef: USER_AVATAR };
  }
  const agent = AGENTS.find(({ id }) => id === target.agentId) ?? AGENTS[0];
  return { type: "agent", ...agent };
};

/** The agent's face in its nine colours and sizes, and the three looks of
 *  who something is with. */
function Avatars() {
  return (
    <Stack gap={3}>
      <StyleguideLabel>
        Avatar de agente: as nove cores e os tamanhos
      </StyleguideLabel>
      <Flex gap={3} wrap="wrap" align="center">
        {AGENT_COLORS.map((color) => (
          <AgentAvatar key={color} color={color} name={`Agente ${color}`} />
        ))}
        <AgentAvatar color={1} size={16} />
        <AgentAvatar color={1} size={22} />
        <AgentAvatar color={1} size={36} />
        <AgentAvatar color={1} size={48} />
      </Flex>
      <StyleguideLabel>
        Responsável: agente, você (a ilustração do perfil; sem ela, a pessoa no
        círculo cinza) e ninguém
      </StyleguideLabel>
      <Flex gap={3} wrap="wrap" align="center">
        <AssigneeAvatar
          assignee={{ type: "agent", color: 3 }}
          name="Follow-up"
        />
        <AssigneeAvatar
          assignee={{ type: "user", avatarRef: USER_AVATAR }}
          name="Você"
        />
        <AssigneeAvatar assignee={{ type: "user" }} name="Você, sem avatar" />
        <AssigneeAvatar assignee={null} name="Ninguém" />
        <AssigneeAvatar assignee={{ type: "agent", color: 3 }} size={36} />
        <AssigneeAvatar
          assignee={{ type: "user", avatarRef: USER_AVATAR }}
          size={36}
        />
        <AssigneeAvatar assignee={{ type: "user" }} size={36} />
        <AssigneeAvatar assignee={null} size={36} />
      </Flex>
    </Stack>
  );
}

/** The menu that hands a chat or a deal over, in its two shapes. */
function AssigneeMenus() {
  const [compact, setCompact] = useState<AssigneeDTO | null>(
    assigneeOf({ type: "agent", agentId: "a2" }),
  );
  const [field, setField] = useState<AssigneeDTO | null>(null);
  return (
    <Stack gap={3}>
      <StyleguideLabel>
        Seletor de responsável: compacto (cabeçalho), campo e salvando
      </StyleguideLabel>
      <Flex gap={4} wrap="wrap" align="center">
        <AssigneeMenu
          value={compact}
          agents={AGENTS}
          userAvatarRef={USER_AVATAR}
          onChange={(target) => setCompact(assigneeOf(target))}
          dataCy="styleguide-assignee-compact"
        />
        <Box w="260px">
          <AssigneeMenu
            variant="field"
            value={field}
            agents={AGENTS}
            userAvatarRef={USER_AVATAR}
            onChange={(target) => setField(assigneeOf(target))}
            dataCy="styleguide-assignee-field"
          />
        </Box>
        <AssigneeMenu
          value={assigneeOf({ type: "user" })}
          agents={AGENTS}
          userAvatarRef={USER_AVATAR}
          onChange={noop}
          isBusy
          dataCy="styleguide-assignee-busy"
        />
      </Flex>
    </Stack>
  );
}

/** The strip of a chat or a deal an agent holds. */
function Banners() {
  return (
    <Stack gap={3}>
      <StyleguideLabel>
        Faixa do agente: barra (acima do campo de mensagem), cartão (entre
        campos), salvando e sem descrição
      </StyleguideLabel>
      <Stack gap={3} maxW="560px">
        <AgentBanner
          agent={AGENTS[1]}
          title="Follow-up está atendendo este chat"
          description="Se você enviar uma mensagem, assume a conversa e o agente para de responder aqui."
          actionLabel="Assumir agora"
          onAction={noop}
          dataCy="styleguide-agent-banner-bar"
        />
        <AgentBanner
          variant="card"
          agent={AGENTS[0]}
          title="SDR Bot cuida deste negócio"
          description="O que pede aprovação vai para você."
          actionLabel="Assumir"
          onAction={noop}
          dataCy="styleguide-agent-banner-card"
        />
        <AgentBanner
          variant="card"
          agent={AGENTS[2]}
          title="Atendimento cuida deste negócio"
          description="O que pede aprovação vai para você."
          actionLabel="Assumir"
          onAction={noop}
          isBusy
        />
        <AgentBanner
          variant="card"
          agent={AGENTS[2]}
          title="Atendimento cuida deste negócio"
          actionLabel="Assumir"
          onAction={noop}
        />
      </Stack>
    </Stack>
  );
}

/** The count over a navigation item, on the backdrop it is drawn on. */
function NavCounts() {
  return (
    <Stack gap={3}>
      <StyleguideLabel>Contador do menu: 1, 12 e acima de 99</StyleguideLabel>
      <Flex
        gap={3}
        p={3}
        w="fit-content"
        borderRadius="xl"
        bg="bg.backdrop"
        data-cy="styleguide-nav-counts"
      >
        {NAV_COUNTS.map((count) => (
          <Box
            key={count}
            position="relative"
            boxSize="40px"
            borderRadius="lg"
            bg="bg.rail"
          >
            <NavCount count={count} />
          </Box>
        ))}
      </Flex>
    </Stack>
  );
}

function AgentsSection() {
  return (
    <>
      <Stack gap={8}>
        <Avatars />
        <AssigneeMenus />
        <Banners />
        <NavCounts />
      </Stack>
    </>
  );
}

const Face = editable(AgentAvatar, {
  name: "text",
  color: { min: 0, max: AGENT_COLOR_COUNT - 1 },
  size: { min: 16, max: 72 },
});
const Banner = editable(AgentBanner, {
  title: "text",
  actionLabel: "text",
  variant: ["bar", "card"],
  isBusy: false,
});
function Ownership() {
  const [mine, setMine] = useState(false);
  return (
    <Banner
      title={
        mine ? "Você assumiu esta conversa" : "SDR Bot cuida desta conversa"
      }
      actionLabel={mine ? "Devolver ao agente" : "Assumir agora"}
      agent={AGENTS[0]}
      onAction={() => setMine(!mine)}
      variant="card"
    />
  );
}

export default {
  example: sample("AgentAvatar · props", () => (
    <Face name="SDR Bot" color={0} size={36} />
  )),
  variants: [
    sample("Responsável", () => <Ownership />),
    sample("Compacto", () => <Face color={3} size={16} name="Follow-up" />),
  ],
  id: "agents",
  title: "Agentes e responsável",
  group: "dados",
  components: [
    "AgentAvatar",
    "AssigneeAvatar",
    "AssigneeMenu",
    "AgentBanner",
    "NavCount",
  ],
  description: "Agentes, responsáveis e contadores de pendências.",
  rule: "Distinga a pessoa conectada, um agente e a ausência de responsável.",
  order: 120,
  Preview: AgentsSection,
} satisfies CatalogEntry;
