import { describe, expect, it } from "vitest";
import { Dish } from "../src/catalog.js";

describe("Dish schema", () => {
  it("accepts a translation for only some languages", () => {
    const d = Dish.parse({
      id: "test-haleem",
      cat: "biryani",
      name: "Test Haleem",
      portions: [["Bowl", 249]],
      veg: false,
      tr: { hi: { name: "टेस्ट हलीम" } },
    });
    expect(d.tr).toEqual({ hi: { name: "टेस्ट हलीम" } });
  });
});
