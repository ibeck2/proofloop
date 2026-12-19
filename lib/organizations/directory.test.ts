import { it, expect } from "vitest";
import { countByCategory } from "@/lib/home/organizationCounts";
import { CATEGORIES } from "./classifyCategory";
import { DIRECTORY_CATEGORIES } from "./directory";

it("自動分類された全分野を検索可能にし、1団体をちょうど1回数える", () => {
  const categories = DIRECTORY_CATEGORIES.map(c => c.category);
  expect(new Set(categories).size).toBe(categories.length);
  const rows = Object.values(CATEGORIES).map(category => ({category, university: null}));
  const counts = countByCategory(rows, DIRECTORY_CATEGORIES);
  expect(counts).toHaveLength(rows.length);
  expect(counts.every(c => c.count === 1)).toBe(true);
});
