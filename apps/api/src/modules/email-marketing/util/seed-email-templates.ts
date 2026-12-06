/**
 * The e-mail templates the local seed (`prisma/seed.ts`) gives the demo
 * account: plain HTML (tables and inline styles, 600px wide), no variables,
 * written so that the sanitizer keeps every byte of it.
 */

export interface SeedEmailTemplate {
  name: string;
  subject: string;
  html: string;
}

/** No blank between tags: what the sanitizer gives back is the same text. */
const compact = (html: string): string => html.replace(/>\s+</g, "><").trim();

const FONT = "font-family:Arial,Helvetica,sans-serif";

const layout = (content: string): string =>
  compact(`
<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Pingo</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4f7">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f7">
      <tbody>
        <tr>
          <td align="center" style="padding:24px 12px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:8px">
              <tbody>
                ${content}
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  </body>
</html>`);

const button = (href: string, label: string): string => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0">
  <tbody>
    <tr>
      <td align="center" bgcolor="#6d28d9" style="border-radius:6px">
        <a href="${href}" target="_blank" style="display:inline-block;padding:12px 24px;${FONT};font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:6px">${label}</a>
      </td>
    </tr>
  </tbody>
</table>`;

export const SEED_WELCOME_TEMPLATE: SeedEmailTemplate = {
  name: "Boas-vindas",
  subject: "Boas-vindas! Que bom ter você por aqui",
  html: layout(`
<tr>
  <td style="padding:32px 32px 8px;${FONT}">
    <h1 style="margin:0;font-size:24px;line-height:32px;color:#111827">Boas-vindas!</h1>
  </td>
</tr>
<tr>
  <td style="padding:8px 32px;${FONT};font-size:16px;line-height:24px;color:#374151">
    <p style="margin:0 0 16px">Obrigado por se cadastrar. A partir de agora você recebe por aqui as nossas novidades, dicas e ofertas, sempre com moderação.</p>
    <p style="margin:0 0 24px">Para começar, conheça tudo o que preparamos para você no nosso site.</p>
    ${button("https://example.com", "Conhecer agora")}
  </td>
</tr>
<tr>
  <td style="padding:24px 32px 32px;${FONT};font-size:14px;line-height:20px;color:#6b7280">
    <p style="margin:0">Até breve,<br>Equipe Pingo</p>
  </td>
</tr>`),
};

export const SEED_PROMO_TEMPLATE: SeedEmailTemplate = {
  name: "Promoção",
  subject: "Só esta semana: 30% de desconto para você",
  html: layout(`
<tr>
  <td style="padding:32px 32px 8px;${FONT}">
    <p style="margin:0 0 8px;font-size:13px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#6d28d9">Oferta especial</p>
    <h1 style="margin:0;font-size:28px;line-height:36px;color:#111827">30% de desconto em todo o site</h1>
  </td>
</tr>
<tr>
  <td style="padding:8px 32px;${FONT};font-size:16px;line-height:24px;color:#374151">
    <p style="margin:0 0 24px">Aproveite para garantir o que estava na sua lista. O desconto já aparece no carrinho, sem cupom.</p>
    ${button("https://example.com/promo", "Ver ofertas")}
  </td>
</tr>
<tr>
  <td style="padding:24px 32px 32px;${FONT};font-size:12px;line-height:18px;color:#9ca3af">
    <p style="margin:0">Oferta válida por 7 dias ou enquanto durarem os estoques. Não cumulativa com outras promoções.</p>
  </td>
</tr>`),
};

export const SEED_EMAIL_TEMPLATES: readonly SeedEmailTemplate[] = [
  SEED_WELCOME_TEMPLATE,
  SEED_PROMO_TEMPLATE,
];

/** Amazon SES's mailbox simulator: it accepts every message and delivers it
 *  nowhere, so a test send to the demo contact reaches no real person. */
export const SEED_DEMO_CONTACT = {
  name: "Contato Demo",
  email: "success@simulator.amazonses.com",
} as const;
