/** Transactional email: invitations and collection-stopped notices (D3). */
export interface Mailer {
  send(message: {
    readonly to: readonly string[];
    readonly subject: string;
    readonly text: string;
  }): Promise<void>;
}

export function resendMailer(config: { readonly apiKey: string; readonly from: string }): Mailer {
  return {
    async send(message) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from: config.from, to: message.to, subject: message.subject, text: message.text }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`Resend answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
    },
  };
}

/** Without RESEND_API_KEY (local development): the message goes to the server log. */
export function consoleMailer(): Mailer {
  return {
    async send(message) {
      console.log(JSON.stringify({ event: "mail", to: message.to, subject: message.subject, text: message.text }));
    },
  };
}
