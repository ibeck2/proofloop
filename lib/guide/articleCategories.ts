export type ArticleCategory =
  | "baito"
  | "career"
  | "study-abroad"
  | "credits"
  | "circle"
  | "money"
  | "living-alone"
  | "gpa"
  | "other";

export const ARTICLE_CATEGORIES: readonly { value: ArticleCategory; label: string }[] = [
  { value: "baito", label: "バイト・インターン" },
  { value: "career", label: "就活" },
  { value: "study-abroad", label: "留学" },
  { value: "credits", label: "単位・授業" },
  { value: "circle", label: "サークル" },
  { value: "money", label: "お金・奨学金" },
  { value: "living-alone", label: "一人暮らし" },
  { value: "gpa", label: "GPA" },
  { value: "other", label: "その他" },
];

export function articleCategoryLabel(value: string): string {
  return ARTICLE_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}
