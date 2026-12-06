/** Where MillionSend delivers a connection's events. */
export interface IEmailWebhookEndpoint {
  /** The connection's URL under the API's public address; `null` when that
   *  address is not a public https URL MillionSend can reach. */
  urlFor(connectionId: string): string | null;
}
