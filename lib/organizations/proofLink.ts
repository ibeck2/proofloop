// 申請者が入力したURL。運営画面でリンクとして扱う前にも同じ確認を行う。
export function proofLink(value: string): string | null {
  const raw = value.trim();
  if (!/^https?:\/\//i.test(raw) || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (!url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
