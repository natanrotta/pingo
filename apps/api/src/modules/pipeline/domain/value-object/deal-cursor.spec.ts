import { ErrorCodes } from "@shared/error/error-codes";
import { decodeDealCursor, encodeDealCursor } from "./deal-cursor";

const id = "0b6f1c1e-5d1a-4c55-9a43-1f2d3e4f5a6b";

describe("deal cursor", () => {
  it("goes back to the place it was made from, in its own order", () => {
    const byPosition = { by: "position", position: "a0V", id } as const;
    expect(decodeDealCursor(encodeDealCursor(byPosition), "manual")).toEqual(
      byPosition,
    );
    const at = new Date("2026-12-04T13:32:00.000Z");
    const byTime = { by: "time", at, id } as const;
    for (const sort of ["longestInStage", "shortestInStage"] as const) {
      expect(decodeDealCursor(encodeDealCursor(byTime), sort)).toEqual(byTime);
    }
  });

  it("refuses a cursor of another order or one made up", () => {
    const manual = encodeDealCursor({ by: "position", position: "a0", id });
    const timed = encodeDealCursor({ by: "time", at: new Date(0), id });
    for (const [cursor, sort] of [
      [manual, "longestInStage"],
      [timed, "manual"],
      ["nope", "manual"],
      [`p.a0.${id}.x`, "manual"],
      [`p.a 0.${id}`, "manual"],
      [`t.-1.${id}`, "shortestInStage"],
      [`t.1.drop table`, "shortestInStage"],
    ] as const) {
      expect(() => decodeDealCursor(cursor, sort)).toThrow(
        expect.objectContaining({ code: ErrorCodes.BAD_REQUEST }),
      );
    }
  });
});
