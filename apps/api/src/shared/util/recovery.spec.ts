import { recoverPages } from "./recovery";
it("keeps scanning after one failed request and caps concurrent enqueues", async () => {
  const ids = Array.from({ length: 10001 }, (_, i) => i + 1);
  const seen: number[] = [];
  let active = 0;
  let high = 0;
  await expect(
    recoverPages<number>(
      500,
      async (after = 0) => ids.filter((id) => id > after).slice(0, 500),
      async (id) => {
        seen.push(id);
        high = Math.max(++active, high);
        await Promise.resolve();
        active--;
        if (id === 2) throw new Error("lost");
      },
    ),
  ).rejects.toThrow("lost");
  expect(high).toBe(4);
  expect(seen).toEqual(ids);
});
