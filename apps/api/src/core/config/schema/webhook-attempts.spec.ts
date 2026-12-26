import { whatsAppSchema } from "./whatsapp.schema";
it("caps legacy webhook settings and preserves stricter budgets", () => {
  const limit = whatsAppSchema.shape.WEBHOOK_MAX_ATTEMPTS;
  expect(limit.parse(undefined)).toBe(3);
  expect(limit.parse("8")).toBe(3);
  expect(limit.parse("2")).toBe(2);
  expect(limit.safeParse("0").success).toBe(false);
});
