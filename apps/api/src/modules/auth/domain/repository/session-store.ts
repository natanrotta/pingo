import type { PlatformFeature } from "@pingo/shared-types";
export type Seat = {
  id: string;
  name: string;
  role: "ADMIN" | "USER";
  owner: boolean;
  tagOptions?: boolean;
  features: PlatformFeature[];
};
export interface SessionStore {
  revoke(id: string, userId: string): Promise<void>;
  read(
    id: string,
    userId: string,
    version: number,
  ): Promise<{ accounts: Seat[]; active?: Seat } | null>;
  select(id: string, userId: string, accountId: string): Promise<boolean>;
  rotate(
    hash: string,
    nextHash: string,
    expiresAt: Date,
  ): Promise<{
    userId: string;
    tokenVersion: number;
    sessionId: string;
  } | null>;
}
