import { describe, expect, it } from "vitest";
import { refreshOrderIds } from "../components/fly/recommend";

type Item = { id: string };

describe("feed refresh ordering", () => {
  it("puts newly available posts before the previously shown order", () => {
    const items: Item[] = [{ id: "old-a" }, { id: "old-b" }, { id: "new-a" }, { id: "new-b" }];

    expect(refreshOrderIds(items, ["old-a", "old-b"], ["new-a", "new-b"])).toEqual([
      "new-a",
      "new-b",
      "old-a",
      "old-b",
    ]);
  });

  it("reorders the existing posts when no new content is available", () => {
    const items: Item[] = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const previous = ["a", "b", "c"];
    const shuffled = refreshOrderIds(items, previous, [], () => 0);

    expect(shuffled).toEqual(["b", "c", "a"]);
    expect(new Set(shuffled)).toEqual(new Set(previous));
  });
});