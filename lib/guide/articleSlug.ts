export const RESERVED_ARTICLE_SLUGS = [
  "credits",
  "money",
  "living-alone",
  "study-abroad",
  "circle",
  "baito",
  "gpa",
  "articles",
] as const;

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
}

export function isReservedSlug(slug: string): boolean {
  return (RESERVED_ARTICLE_SLUGS as readonly string[]).includes(slug);
}
