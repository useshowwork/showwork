import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { getCalendarReportingData } from "@/lib/reporting/data";
import { renderReportingPdf } from "@/lib/reporting/renderPdf";
import type { Report } from "@/components/calendars/CalendarReportingPanel";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const creator = await getCurrentCreator();

    if (!creator) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id } = await params;

    if (!(await hasCalendarPermission(
      creator.id,
      id,
      "analytics.view"
    ))) {
      return NextResponse.json(
        { error: "Not found." },
        { status: 404 }
      );
    }

    const report = await getCalendarReportingData(
      id,
      req.nextUrl.searchParams,
      true,
      false
    );

    if (!report.advancedAccess) {
      return NextResponse.json(
        { error: "PDF reporting requires advanced analytics access." },
        { status: 403 }
      );
    }

    // Export only authorized reporting data.
    // No lead records or customer identities are included.

    const serialized = JSON.parse(
      JSON.stringify(report)
    ) as Report;

    const scope = req.nextUrl.searchParams.get("platform") || "";

    const pdf = await renderReportingPdf(
      serialized,
      scope
    );

    const filename =
      `Showwork-Performance-${serialized.period.start.slice(0, 10)}` +
      `-${serialized.period.end.slice(0, 10)}.pdf`;

    return new NextResponse(
      new Uint8Array(pdf),
      {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store, private",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  } catch (error) {
    console.error("REPORTING_PDF_EXPORT_FAILED", {
      name: error instanceof Error ? error.name : "UnknownError",
    });

    return NextResponse.json(
      { error: "Could not generate your performance report." },
      { status: 500 }
    );
  }
}
