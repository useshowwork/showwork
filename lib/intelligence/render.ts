import { groups, finding, narrative } from "./findings";
import { metrics, caveat, summary, type Filters, type Cell } from "./catalog";
export const formats = ["CSV", "XLSX", "SVG", "PNG", "PDF"];
export type Report = {
  title: string;
  description: string;
  commentary: string;
  blocks: string[];
  filters: Filters;
};
export const blocks = ["Highlights", "Chart", "Comparison table", "Commentary"];
export function report(input: Report, filters: Filters): Report {
  const { title, description, commentary } = input;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 100 ||
    [description, commentary].some(
      (v) => typeof v !== "string" || v.length > 1500,
    ) ||
    !Array.isArray(input.blocks) ||
    !input.blocks.length ||
    input.blocks.length > 4 ||
    input.blocks.some((v) => !blocks.includes(v))
  )
    throw Error("report");
  return { title, description, commentary, blocks: input.blocks, filters };
}
function esc(v: string) {
  return v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
export function safe(v: unknown) {
  return typeof v === "string" && /^[\s\x00-\x1f]*[=+@-]/.test(v) ? "'" + v : v;
}
export async function render(
  format: string,
  r: Report,
  rows: Cell[],
  commercial = false,
) {
  if (!rows.length || !formats.includes(format)) throw Error("empty");
  if (rows.some(x => x.coverage.includes("Synthetic demo data")))
    r = { ...r, title: "[Synthetic demo] " + r.title };
  const f = r.filters;
  const sections = groups(rows, f);
  const meta = [
    ["Showwork Intelligence", r.title],
    ["Description", r.description],
    ["Generated UTC", new Date().toISOString()],
    ["Period", f.from + " to " + f.to + " · Africa/Lagos"],
    ["Definition", sections.map((x) => x.title).join(" | ")],
    ["Source", Array.from(new Set(sections.map((x) => x.source))).join(", ")],
    ["Filters", JSON.stringify(f)],
    [
      "Coverage",
      "Eligible contributors per row. Maximum 200 groups. Open periods incomplete.",
    ],
    [
      "Limitations",
      commercial
        ? "Commercial Pulse release · separately consenting respondents · minimum 100 per answer and complement · counts rounded down to tens · no national inference"
        : caveat,
    ],
    ["Summary", commercial ? "Approved survey results" : narrative(rows, f)],
    ["Research notes", r.commentary],
  ];
  const table = [
    [
      "Metric",
      "Group",
      "Value",
      "Sample",
      "P25",
      "Median",
      "P75",
      "P90",
      "Updated UTC",
      "Coverage",
    ],
    ...rows.map((x) => [
      x.metric || f.metric,
      x.label,
      x.value,
      x.sample,
      x.p25,
      x.median,
      x.p75,
      x.p90,
      x.asOf,
      x.coverage,
    ]),
  ];
  if (format === "CSV")
    return Buffer.from(
      "\ufeff" +
        [...meta, [], ...table]
          .map((row) =>
            row
              .map(
                (x) => '"' + String(safe(x) ?? "").replaceAll('"', '""') + '"',
              )
              .join(","),
          )
          .join("\r\n"),
    );
  if (format === "XLSX") {
    const { utils, write } = await import("xlsx");
    const book = utils.book_new();
    for (const [name, data] of [
      ["Results", table],
      ["Methodology", meta],
    ] as const) {
      const sheet = utils.aoa_to_sheet(data.map((row) => row.map(safe)));
      sheet["!cols"] = [
        { wch: 45 },
        { wch: name === "Results" ? 20 : 100 },
        { wch: 18 },
        { wch: 16 },
        { wch: 14 },
        { wch: 26 },
        { wch: 32 },
      ];
      utils.book_append_sheet(book, sheet, name);
    }
    return write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
  }
  const max = Math.max(1, ...rows.map((x) => x.value));
  if (format === "PDF") {
    const PDF = (await import("pdfkit")).default;
    const doc = new PDF({ size: "A4", margin: 48, info: { Title: r.title } });
    const chunks: Buffer[] = [];
    const result = new Promise<Buffer>((resolve, reject) => {
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
    });
    const space = () => {
      if (doc.y > 720) doc.addPage();
    };
    doc
      .fillColor("#2262DC")
      .fontSize(11)
      .text(
        commercial
          ? "SHOWWORK     /     BUSINESS PULSE    ·    COMMERCIAL"
          : "SHOWWORK    /    INTELLIGENCE                                    INTERNAL",
      )
      .moveDown()
      .fillColor("#142b50")
      .fontSize(24)
      .text(r.title)
      .moveDown(0.5)
      .fontSize(11)
      .text(r.description);
    for (const [index, g] of sections.entries()) {
      if (index) doc.addPage();
      doc
        .moveDown()
        .fillColor("#142b50")
        .fontSize(13)
        .text(g.title)
        .fontSize(10)
        .text(g.source + "   " + f.from + " to " + f.to);
      const rows = g.rows,
        max = Math.max(1, ...rows.map((x) => x.value));
      if (!rows.length) {
        doc.text("No eligible cohort available.");
        continue;
      }
      for (const block of r.blocks) {
        if (index && block === "Commentary") continue;
        space();
        doc
          .moveDown()
          .fillColor("#2262DC")
          .fontSize(15)
          .text(block)
          .moveDown(0.5)
          .fontSize(10)
          .fillColor("#142b50");
        if (block === "Highlights")
          doc.text(finding(rows, { ...f, metric: g.metric }));
        else if (block === "Commentary") doc.text(r.commentary);
        else
          for (const x of rows) {
            space();
            doc.text(
              x.label +
                "   /   " +
                x.value +
                "    n=" +
                x.sample +
                (block === "Chart"
                  ? ""
                  : "   P25 " +
                    (x.p25 ?? "—") +
                    "   P90 " +
                    (x.p90 ?? "—") +
                    "    Median " +
                    (x.median ?? "—") +
                    "   P75 " +
                    (x.p75 ?? "—") +
                    "   " +
                    x.coverage +
                    "   " +
                    x.asOf),
            );
            if (block === "Chart")
              doc
                .rect(48, doc.y + 2, (460 * x.value) / max, 5)
                .fill("#2262DC")
                .fillColor("#142b50");
            doc.moveDown();
          }
      }
    }
    doc.addPage().fontSize(16).text("Methodology").moveDown().fontSize(10);
    for (const [k, v] of meta.slice(2, 9)) doc.text(k + "    " + v).moveDown();
    doc
      .text("Contributors by group")
      .text(rows.map((x) => x.label + " (" + x.sample + ")").join(", "));
    doc.end();
    return result;
  }
  if (rows.length > 200) throw Error("Select fewer groups for image exports");
  const notes = meta
    .filter(([k]) => !["Research notes", "Description", "Summary"].includes(k))
    .flatMap(([k, v]) => (k + " · " + v).match(/.{1,100}/gu) || []);
  const height = 100 + notes.length * 23 + rows.length * 55;
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}"><rect width="100%" height="100%" fill="white"/><g fill="#13294b" font-family="sans-serif" font-size="17">${notes.map((v, i) => `<text x="40" y="${40 + i * 23}">${esc(v)}</text>`).join("")}${rows.map((x, i) => `<g transform="translate(40 ${80 + notes.length * 23 + i * 55})"><text>${esc((x.metric || f.metric) + " / " + x.label.slice(0, 76))} · ${x.value} · n=${x.sample}</text><rect y="9" width="${(1080 * x.value) / Math.max(1, ...rows.filter((y) => x.metric === y.metric).map((y) => y.value))}" height="14" fill="#2262dc"/></g>`).join("")}</g></svg>`,
  );
  if (format === "SVG") return svg;
  const sharp = (await import("sharp")).default;
  return sharp(svg, { density: 144 }).png().toBuffer();
}
