import {
  EMAIL_CONNECTION_STATUSES,
  type EmailConnectionStatus,
} from "@pingo/shared-types";
import { email_connection_status } from "@generated/prisma/enums";

describe("EmailConnectionStatus wire contract", () => {
  it("matches the Prisma email_connection_status enum", () => {
    expect([...EMAIL_CONNECTION_STATUSES].sort()).toEqual(
      Object.values(email_connection_status).sort(),
    );
    expectTypeOf<EmailConnectionStatus>().toEqualTypeOf<email_connection_status>();
  });
});
