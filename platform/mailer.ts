/** Transactional email: invitations and collection-stopped notices (D3). */
export interface Mailer {
  send(message: {
    readonly to: readonly string[];
    readonly subject: string;
    readonly text: string;
  }): Promise<void>;
}

export function resendMailer(config: { readonly apiKey: string; readonly from: string }): Mailer {
  // TODO: POST https://api.resend.com/emails with Bearer apiKey.
  void config;
  throw new Error("not implemented");
}
