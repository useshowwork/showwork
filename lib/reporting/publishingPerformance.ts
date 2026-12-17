export type Observation = {
  hours: number;
  reach?: number | null;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
};
export type ObservedPost = {
  id: string;
  connectionId: string;
  postType: string | null;
  publishedAt: string;
  linked?: boolean;
  checkpoints?: Record<string, Observation> | null;
};
export type Measure =
  "reach" | "views" | "reactions" | "shares" | "saves" | "rate";
export function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length
    ? (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2
    : null;
}
export function observations(
  posts: ObservedPost[],
  age: number,
  metric: Measure,
) {
  return posts
    .flatMap((p) => {
      const x = p.checkpoints?.[age],
        date = new Date(p.publishedAt);
      if (
        !p.postType ||
        !x ||
        !Number.isFinite(date.getTime()) ||
        !Number.isFinite(x.hours) ||
        Math.abs(x.hours - age) > 6
      )
        return [];
      const interactions =
        x.likes != null && x.comments != null && x.likes >= 0 && x.comments >= 0
          ? x.likes + x.comments
          : null;
      const value =
        metric === "rate"
          ? interactions != null && x.reach != null && x.reach > 0
            ? (100 * interactions) / x.reach
            : null
          : metric === "reactions"
            ? interactions
            : x[metric];
      if (value == null || !Number.isFinite(value) || value < 0) return [];
      return [
        {
          ...p,
          value,
          date,
          hours: x.hours,
          format: p.postType,
          slot: Math.floor(date.getHours() / 3),
          weekend: [0, 6].includes(date.getDay()),
        },
      ];
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}
type Row = ReturnType<typeof observations>[number];
export function comparePublishing(rows: Row[], confirmed: Set<string>) {
  const remaining = new Set(
    rows.filter((r) => !r.linked && confirmed.has(r.id)),
  );
  const pairs: Array<[Row, Row]> = [];
  for (const item of rows) {
    if (!item.linked || !confirmed.has(item.id)) continue;
    const distance = (other: Row) => Math.abs(+item.date - +other.date);
    const other = [...remaining]
      .filter(
        (r) =>
          r.connectionId === item.connectionId &&
          r.format === item.format &&
          r.slot === item.slot &&
          r.weekend === item.weekend &&
          Math.abs(r.hours - item.hours) <= 3 &&
          distance(r) <= 28 * 86400000,
      )
      .sort((a, b) => distance(a) - distance(b))[0];
    if (other) {
      remaining.delete(other);
      pairs.push([item, other]);
    }
  }
  const direct = median(pairs.map(([, b]) => b.value)),
    showwork = median(pairs.map(([a]) => a.value));
  const lower = pairs.filter(([a, b]) => a.value < b.value).length;
  return {
    pairs,
    direct,
    showwork,
    lower,
    alert:
      pairs.length >= 10 &&
      direct != null &&
      direct > 0 &&
      showwork != null &&
      showwork <= direct * 0.8 &&
      lower >= pairs.length * 0.8,
  };
}
export function leaders(rows: Row[], key: (r: Row) => string) {
  const buckets = new Map<string, number[]>();
  for (const row of rows) {
    const name = key(row);
    const values = buckets.get(name) ?? [];
    values.push(row.value);
    buckets.set(name, values);
  }
  const ranked = Array.from(buckets, ([name, values]) => ({
    name,
    count: values.length,
    score: median(values)!,
  }))
    .filter((x) => x.count >= 5)
    .sort((a, b) => b.score - a.score);
  return ranked.length > 1 && ranked[0].score > ranked[1].score
    ? ranked.slice(0, 2)
    : [];
}
