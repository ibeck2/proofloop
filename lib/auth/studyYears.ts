// 日本の4月始まりの年度で、翌年度入学の新入生と6年制課程にも対応する。
// 年度が変わった後も保存済みの年度を選択肢から落とさない。
export function studyYears(now: Date, admission = "", graduation = "") {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = jst.getUTCFullYear() - (jst.getUTCMonth() < 3 ? 1 : 0);
  function options(first: number, last: number, current: string) {
    const years = Array.from({length: last - first + 1}, (_, i) => String(last - i));
    if (current && !years.includes(current)) years.push(current);
    return years;
  }
  return {
    admission: options(year - 7, year + 1, admission),
    graduation: options(year, year + 7, graduation),
  };
}
