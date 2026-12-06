/**
 * The unsubscribe link of one recipient: a public URL that names the
 * recipient and carries this server's signature of it, so nobody can make
 * the link of another person.
 */
export interface IEmailUnsubscribeLinks {
  /**
   * Whether the links reach this API from a mailbox: a public https base,
   * or any base locally. The send loop never sends without it.
   */
  readonly usable: boolean;
  urlFor(recipientId: string): string;
  /** The recipient a token was signed for; `null` for any other token. */
  verify(token: string): string | null;
}
