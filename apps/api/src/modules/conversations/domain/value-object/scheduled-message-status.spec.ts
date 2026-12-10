import {
  SCHEDULED_MESSAGE_STATUSES,
  type ScheduledMessageStatus,
} from "@pingo/shared-types";
import { scheduled_message_status } from "@generated/prisma/enums";

describe("Scheduled message statuses wire contract", () => {
  it("matches the Prisma scheduled_message_status enum", () => {
    expect([...SCHEDULED_MESSAGE_STATUSES].sort()).toEqual(
      Object.values(scheduled_message_status).sort(),
    );
    expectTypeOf<ScheduledMessageStatus>().toEqualTypeOf<scheduled_message_status>();
  });
});
