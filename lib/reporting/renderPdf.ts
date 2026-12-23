import PDFDocument from "pdfkit";
import type { Report } from "@/components/calendars/CalendarReportingPanel";

const COLORS = {
  blue: "#2262DC",
  text: "#0F172A",
  muted: "#64748B",
  line: "#E2E8F0",
  light: "#F8FAFC",
};

const format = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value)
    ? "Unavailable"
    : new Intl.NumberFormat("en-GB", {
        maximumFractionDigits: 2,
      }).format(value);

const clean = (value: unknown) =>
  String(value ?? "")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ")
    .trim();

const date = (value: string) => value.slice(0, 10);

const metricLabels: Record<string, string> = {
  followers: "Followers",
  reach: "Reach",
  views: "Video views",
  engagement: "Engagements",
  impressions: "Impressions",
  likes: "Likes",
  comments: "Comments",
  shares: "Shares",
  saves: "Saves",
  postMediaViews: "Post media views",
};

export async function renderReportingPdf(
  report: Report,
  scope: string,
  workspaceName = "Marketing workspace"
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      bufferPages: true,
      info: {
        Title: "Showwork Performance Report",
        Author: "Showwork",
        Subject: "Marketing Analytics and Reporting",
      },
    });

    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const width = 499;

    function ensureSpace(height: number) {
      if (doc.y + height > 745) {
        doc.addPage();
      }
    }

    function section(title: string) {
      ensureSpace(75);

      doc.moveDown(1.4);
      doc.font("Helvetica-Bold")
        .fontSize(17)
        .fillColor(COLORS.text)
        .text(title);

      doc.moveDown(0.6);
    }

    function paragraph(value: string) {
      doc.font("Helvetica")
        .fontSize(10)
        .fillColor(COLORS.muted)
        .text(clean(value), {
          width,
          lineGap: 4,
        });

      doc.moveDown(0.6);
    }

    function divider() {
      const y = doc.y + 5;

      doc.moveTo(48, y)
        .lineTo(547, y)
        .strokeColor(COLORS.line)
        .lineWidth(0.6)
        .stroke();

      doc.y = y + 12;
    }

    function metric(
      title: string,
      value: number | null | undefined,
      basis: string,
      delta?: number | null,
      percent?: number | null,
      note?: string
    ) {
      ensureSpace(115);

      doc.font("Helvetica")
        .fontSize(10)
        .fillColor(COLORS.muted)
        .text(clean(title));

      doc.moveDown(0.3);

      doc.font("Helvetica-Bold")
        .fontSize(24)
        .fillColor(COLORS.text)
        .text(format(value));

      doc.moveDown(0.3);

      if (report.advancedAccess && delta != null) {
        paragraph(
          `Recorded change: ${delta > 0 ? "+" : ""}${format(delta)}` +
          (percent != null
            ? ` (${percent > 0 ? "+" : ""}${format(percent)}%)`
            : "")
        );
      }

      paragraph(basis || "Reporting basis unavailable.");

      if (note) paragraph(note);

      divider();
    }

    // Report introduction

    doc.font("Helvetica-Bold")
      .fontSize(20)
      .fillColor(COLORS.blue)
      .text("showwork.");

    doc.moveDown(2.5);

    doc.font("Helvetica")
      .fontSize(11)
      .fillColor(COLORS.muted)
      .text("MARKETING INTELLIGENCE");

    doc.moveDown(0.6);

    doc.font("Helvetica-Bold")
      .fontSize(34)
      .fillColor(COLORS.text)
      .text("Performance\nReport", {
        lineGap: 4,
      });

    doc.moveDown(1.2);

    doc.font("Helvetica")
      .fontSize(14)
      .fillColor(COLORS.text)
      .text(clean(workspaceName));

    doc.moveDown(0.8);

    paragraph(
      `${date(report.period.start)} to ${date(report.period.end)}`
    );

    paragraph(
      `Channels: ${clean(scope || "All channels")}`
    );

    paragraph(
      `Generated: ${new Date().toISOString().slice(0, 10)} (UTC)`
    );

    divider();

    section("About this report");

    paragraph(
      "This report summarizes available marketing performance " +
      "observations for the selected reporting scope. " +
      "Metrics are presented according to their original reporting basis."
    );

    paragraph(
      "Unavailable observations are not treated as zero. " +
      "Platform definitions, permissions and reporting windows may differ."
    );

    if (report.advancedAccess) {
      paragraph(
        `Comparison period: ${date(report.comparisonPeriod.start)} ` +
        `to ${date(report.comparisonPeriod.end)}. ` +
        "Comparisons are included only where available."
      );
    }

    // Performance metrics

    doc.addPage();
    section("Performance overview");

    for (const [key, item] of Object.entries(report.performance)) {
      metric(
        metricLabels[key] ||
          key.replace(/([a-z])([A-Z])/g, "$1 $2"),
        item.value,
        item.basis,
        item.delta,
        item.percent,
        item.note
      );
    }

    // Channel coverage

    section("Channel performance");

    const connected = report.connections.filter(
      account =>
        account.status === "CONNECTED" &&
        account.platform !== "YOUTUBE"
    );

    paragraph(
      `${connected.length} connected reporting accounts in scope.`
    );

    if (!connected.length) {
      paragraph("No connected reporting accounts are available.");
    }

    for (const account of connected) {
      ensureSpace(125);

      doc.font("Helvetica-Bold")
        .fontSize(13)
        .fillColor(COLORS.text)
        .text(clean(account.accountName || account.username || account.platform));

      paragraph(account.platform);

      const latest = [...account.accountMetricSnapshots]
        .sort((a, b) =>
          b.snapshotDate.localeCompare(a.snapshotDate)
        )[0];

      if (!latest) {
        paragraph("No recorded observations.");
      } else {
        paragraph(`Snapshot date: ${date(latest.snapshotDate)}`);

        paragraph(
          `Followers: ${format(latest.followers)}\n` +
          `Reach: ${format(latest.reach)}\n` +
          `Recorded views: ${format(latest.views)}\n` +
          `Recorded engagement: ${format(latest.engagement)}`
        );
      }

      paragraph(
        `Last successful update: ${
          account.lastSyncAt
            ? date(account.lastSyncAt)
            : "Unavailable"
        }`
      );

      divider();
    }

    // Top published content

    doc.addPage();
    section("Top performing content");

    paragraph(
      "Ranked by available lifetime engagement counters for " +
      "posts published during the selected period. " +
      "These are not necessarily engagements earned during the period."
    );

    const posts = [...report.accountPosts]
      .filter(post => post.engagement != null)
      .sort((a, b) =>
        (b.engagement ?? 0) - (a.engagement ?? 0)
      )
      .slice(0, 10);

    if (!posts.length) {
      paragraph("No measured posts are available for this period.");
    }

    posts.forEach((post, index) => {
      ensureSpace(140);

      doc.font("Helvetica-Bold")
        .fontSize(12)
        .fillColor(COLORS.text)
        .text(
          `${String(index + 1).padStart(2, "0")}. ` +
          clean(post.caption || post.postType || "Published post")
            .slice(0, 240)
        );

      paragraph(
        `${post.platform} | ${date(post.publishedAt)}`
      );

      paragraph(
        `Lifetime engagements: ${format(post.engagement)}\n` +
        `Lifetime reach: ${format(post.reach)}\n` +
        `Lifetime views: ${format(post.views)}`
      );

      divider();
    });

    // Methodology

    section("Data limitations");

    paragraph(
      "Social platforms may use different metric definitions and " +
      "reporting windows. Cross-platform counts are not necessarily " +
      "unique people. Daily reach can include repeat audiences."
    );

    paragraph(
      "Post counters can continue changing after the reporting period. " +
      "Missing data, disconnected accounts and restricted permissions " +
      "may affect reporting completeness."
    );

    // Page numbers and footer

    const pages = doc.bufferedPageRange();

    for (
      let page = pages.start;
      page < pages.start + pages.count;
      page++
    ) {
      doc.switchToPage(page);

      const previousBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      doc.moveTo(48, 785)
        .lineTo(547, 785)
        .strokeColor(COLORS.line)
        .lineWidth(0.5)
        .stroke();

      doc.font("Helvetica")
        .fontSize(9)
        .fillColor(COLORS.muted)
        .text("Generated by Showwork", 48, 797, {
          lineBreak: false,
        });

      doc.text(
        `${page - pages.start + 1} / ${pages.count}`,
        460,
        797,
        {
          width: 87,
          align: "right",
          lineBreak: false,
        }
      );

      doc.page.margins.bottom = previousBottom;
    }

    doc.end();
  });
}
