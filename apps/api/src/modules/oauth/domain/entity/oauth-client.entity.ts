import type {
  OAuthClientKind,
  OAuthClientSummaryDTO,
} from "@pingo/shared-types";
import { CLIENT_METADATA_TTL_MS } from "@modules/oauth/constant/oauth";
import { matchesRedirectUri, redirectHost } from "../value-object/redirect-uri";

export interface OAuthClientProps {
  id: string;
  /** What the client calls itself in the protocol: ours for a registered
   *  one, the URL of its metadata document otherwise. */
  clientId: string;
  kind: OAuthClientKind;
  name: string;
  redirectUris: string[];
  clientUri: string | null;
  /** For a metadata document: when it was last read. */
  updatedAt: Date;
}

/** A platform that asks to connect. Always a public client: it holds no
 *  secret, and its name is its own word. */
export class OAuthClient {
  constructor(private readonly props: OAuthClientProps) {}

  get id(): string {
    return this.props.id;
  }

  get clientId(): string {
    return this.props.clientId;
  }

  get kind(): OAuthClientKind {
    return this.props.kind;
  }

  get name(): string {
    return this.props.name;
  }

  get clientUri(): string | null {
    return this.props.clientUri;
  }

  allowsRedirect(uri: string): boolean {
    return matchesRedirectUri(uri, this.props.redirectUris);
  }

  /** A registered client never goes stale; the copy of a metadata document
   *  does, and is then read again. */
  isFresh(now: Date): boolean {
    return (
      this.props.kind === "registered" ||
      now.getTime() - this.props.updatedAt.getTime() < CLIENT_METADATA_TTL_MS
    );
  }

  /** What the consent screen says about who asks, for one redirect URI. */
  summary(redirectUri: string): OAuthClientSummaryDTO {
    return {
      name: this.name,
      kind: this.kind,
      uri: this.clientUri,
      redirectHost: redirectHost(redirectUri),
    };
  }
}
