import { createHash } from "node:crypto";
export const invitationHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export type Actor = { userId: string; accountId: string };
export type Invite = {
  email: string;
  role: "ADMIN" | "USER";
  features: string[];
};
