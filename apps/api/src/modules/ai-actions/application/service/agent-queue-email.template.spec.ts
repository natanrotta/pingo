import { renderAgentQueueEmail } from "./agent-queue-email.template";

const vars = {
  userName: "Bia",
  agentName: "SDR & Bot",
  reason: "failures" as const,
  count: 20,
  agentsUrl: "https://app.example.com/ai-actions?tab=agents",
  logoUrl: "https://app.example.com/pingo-icon.svg",
};

describe("renderAgentQueueEmail", () => {
  it.each([
    ["pt-BR", "não aceitou 20 entregas seguidas", "foi chamado 20 vezes"],
    ["en", "did not accept 20 deliveries in a row", "was called 20 times"],
    ["es", "no aceptó 20 entregas seguidas", "fue llamado 20 veces"],
  ])("tells in %s why it stopped and where to go", (locale, why, loop) => {
    const { html, text } = renderAgentQueueEmail({ ...vars, locale });
    expect(html).toContain(`lang="${locale}"`);
    expect(html).toContain(vars.agentsUrl);
    expect(text).toContain(why);
    expect(text).toContain("SDR & Bot");
    const held = renderAgentQueueEmail({ ...vars, locale, reason: "loop" });
    expect(held.text).toContain(loop);
  });

  it("tells a loop, which holds one subject, from a queue that is paused", () => {
    const [loop, gone] = (["loop", "gone"] as const).map((reason) =>
      renderAgentQueueEmail({ ...vars, reason }),
    );
    expect(gone!.text).toContain("não existe mais (410)");
    expect(gone!.subject).toContain("pausada");
    expect(loop!.subject).not.toContain("pausada");
    expect(loop!.text).toContain("Os outros assuntos continuam");
  });
});
