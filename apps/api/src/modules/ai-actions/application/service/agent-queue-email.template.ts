import {
  type EmailLocale,
  resolveEmailLocale,
} from "@shared/util/email/email-layout";
import { renderNoticeEmail } from "@shared/util/email/notice-email";

export interface AgentQueueEmailVars {
  userName: string;
  agentName: string;
  /** Its URL failed too many times, or is gone: the queue was paused. Or it
   *  was called too often about one subject: that subject is held. */
  reason: "failures" | "gone" | "loop";
  /** Given up in a row, or works of a subject in an hour. */
  count: number;
  agentsUrl: string;
  logoUrl: string;
  locale?: string;
}

type Reason = AgentQueueEmailVars["reason"];

interface Copy {
  subject: Record<Reason, string>;
  brandTagline: string;
  headline: (name: string) => string;
  why: Record<Reason, (agent: string, count: number) => string>;
  now: Record<Reason, string>;
  cta: string;
  footer: string;
}

const paused = <T>(text: T, loop: T): Record<Reason, T> => ({
  failures: text,
  gone: text,
  loop,
});

const COPY: Record<EmailLocale, Copy> = {
  "pt-BR": {
    subject: paused(
      "A fila de um agente foi pausada — Pingo",
      "Um agente está em ciclo — Pingo",
    ),
    brandTagline: "Pingo · Seu gateway de mensagens",
    headline: (name) => `Olá, ${name}`,
    why: {
      failures: (agent, count) =>
        `O endereço do agente ${agent} não aceitou ${count} entregas seguidas, mesmo depois das novas tentativas. Por isso, pausamos a fila dele.`,
      gone: (agent) =>
        `O endereço do agente ${agent} respondeu que não existe mais (410). Por isso, pausamos a fila dele.`,
      loop: (agent, count) =>
        `O agente ${agent} foi chamado ${count} vezes ou mais em uma hora sobre o mesmo assunto. Isso costuma acontecer quando dois agentes, ou o agente e um robô do outro lado da conversa, respondem um ao outro sem parar.`,
    },
    now: paused(
      "Enquanto a fila estiver pausada, o que acontece na conta não chega a ele. Corrija o endereço, retome a fila e reenvie o que falhou.",
      "Seguramos as próximas chamadas sobre esse assunto até a hora passar. Os outros assuntos continuam normalmente. Veja na fila do agente o que o chamou.",
    ),
    cta: "Ver agentes",
    footer: "Você recebeu este e-mail porque administra esta conta na Pingo.",
  },
  en: {
    subject: paused(
      "The queue of an agent was paused — Pingo",
      "An agent is in a loop — Pingo",
    ),
    brandTagline: "Pingo · Your messaging gateway",
    headline: (name) => `Hi ${name},`,
    why: {
      failures: (agent, count) =>
        `The address of the agent ${agent} did not accept ${count} deliveries in a row, even after the retries, so we paused its queue.`,
      gone: (agent) =>
        `The address of the agent ${agent} answered that it no longer exists (410), so we paused its queue.`,
      loop: (agent, count) =>
        `The agent ${agent} was called ${count} times or more in one hour about the same subject. This usually happens when two agents, or the agent and a bot on the other side of the conversation, keep answering each other.`,
    },
    now: paused(
      "While the queue is paused, what happens in the account does not reach it. Fix the address, resume the queue and send again what failed.",
      "We hold the next calls about that subject until the hour passes. Every other subject goes on as usual. See in the agent's queue what called it.",
    ),
    cta: "See agents",
    footer: "You got this email because you manage this account on Pingo.",
  },
  es: {
    subject: paused(
      "Se pausó la cola de un agente — Pingo",
      "Un agente está en un bucle — Pingo",
    ),
    brandTagline: "Pingo · Tu gateway de mensajería",
    headline: (name) => `Hola, ${name}`,
    why: {
      failures: (agent, count) =>
        `La dirección del agente ${agent} no aceptó ${count} entregas seguidas, incluso después de los reintentos. Por eso pausamos su cola.`,
      gone: (agent) =>
        `La dirección del agente ${agent} respondió que ya no existe (410). Por eso pausamos su cola.`,
      loop: (agent, count) =>
        `El agente ${agent} fue llamado ${count} veces o más en una hora sobre el mismo asunto. Suele ocurrir cuando dos agentes, o el agente y un robot al otro lado de la conversación, se responden sin parar.`,
    },
    now: paused(
      "Mientras la cola esté pausada, lo que ocurre en la cuenta no le llega. Corrige la dirección, reanuda la cola y reenvía lo que falló.",
      "Retenemos las próximas llamadas sobre ese asunto hasta que pase la hora. Los demás asuntos siguen con normalidad. Mira en la cola del agente qué lo llamó.",
    ),
    cta: "Ver agentes",
    footer: "Recibiste este correo porque administras esta cuenta en Pingo.",
  },
};

/** What an ADMIN reads when an agent stops being called. */
export function renderAgentQueueEmail(vars: AgentQueueEmailVars): {
  subject: string;
  html: string;
  text: string;
} {
  const locale = resolveEmailLocale(vars.locale);
  const { subject, headline, why, now, ...copy } = COPY[locale];
  return renderNoticeEmail({
    ...copy,
    locale,
    subject: subject[vars.reason],
    headline: headline(vars.userName),
    why: why[vars.reason](vars.agentName, vars.count),
    highlight: vars.agentName,
    now: now[vars.reason],
    url: vars.agentsUrl,
    logoUrl: vars.logoUrl,
  });
}
