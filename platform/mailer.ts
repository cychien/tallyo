/** Transactional email: invitations and collection-stopped notices (D3). */
export interface Mailer {
  send(message: {
    readonly to: readonly string[];
    readonly subject: string;
    readonly text: string;
    readonly html: string;
  }): Promise<void>;
}

/** The part of Cloudflare's `send_email` binding the mailer uses. */
export interface SendEmailBinding {
  send(message: {
    readonly from: { readonly email: string; readonly name: string };
    readonly to: string[];
    readonly subject: string;
    readonly text: string;
    readonly html: string;
  }): Promise<{ readonly messageId: string }>;
}

/** Cloudflare Email Sending through the app Worker's `EMAIL` binding; `from` must be on an onboarded domain. */
export function cloudflareMailer(config: {
  readonly from: string;
  readonly binding?: () => Promise<SendEmailBinding>;
}): Mailer {
  let binding: Promise<SendEmailBinding> | undefined;
  const email = () => (binding ??= (config.binding ?? emailBinding)());
  return {
    async send(message) {
      await (await email()).send({
        from: { email: config.from, name: "Tallyo" },
        to: [...message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    },
  };
}

async function emailBinding(): Promise<SendEmailBinding> {
  const { env } = await import("cloudflare:workers");
  const found = (env as { EMAIL?: SendEmailBinding }).EMAIL;
  if (!found) throw new Error("The EMAIL send_email binding is missing");
  return found;
}

/** Without MAIL_FROM (local development): the message goes to the server log, its text part only. */
export function consoleMailer(): Mailer {
  return {
    async send(message) {
      console.log(JSON.stringify({ event: "mail", to: message.to, subject: message.subject, text: message.text }));
    },
  };
}
