import type { PlatformFeature } from "@pingo/shared-types";
type Grant = { key: PlatformFeature };
export type Role = "ADMIN" | "USER";
export interface Invite {
  email: string;
  role: Role;
  features: PlatformFeature[];
}
export interface Team {
  next: { member: string; invitation: string } | null;
  members: {
    id: string;
    is_owner: boolean;
    user: { name: string; email: string };
    role: Role;
    features: Grant[];
  }[];
  invitations: { id: string; email: string; role: Role; features: Grant[] }[];
}
