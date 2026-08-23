export function isPathActive(pathname: string, matchPrefixes: readonly string[]): boolean {
  return matchPrefixes.some((prefix) => {
    if (prefix === "/") return pathname === "/";
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  });
}
