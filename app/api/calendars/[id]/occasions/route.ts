import { NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { db } from "@/lib/db";
import { available, DAY, queueYears } from "@/lib/occasions/cache";
import { preferences, type Occasion } from "@/lib/occasions/preferences";
type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store" };
async function permitted(id: string, write: boolean) {
  if (!available()) return false;
  const user = await getCurrentCreator();
  return (
    !!user &&
    (await hasCalendarPermission(
      user.id,
      id,
      write ? "knowledge.manage" : "knowledge.view",
    ))
  );
}
async function read(id: string) {
  const pref = await db.occasionPreference.findUnique({
    where: { calendarId: id },
  });
  if (!pref)
    return NextResponse.json({ preferences: null, years: [] }, { headers });
  const year = new Date().getUTCFullYear();
  const rows = await db.occasionCache.findMany({
    where: { market: pref.market, year: { in: [year, year + 1] } },
    orderBy: { year: "asc" },
  });
  return NextResponse.json(
    {
      preferences: pref.preferences,
      years: rows.map((r) => ({
        year: r.year,
        status:
          r.refreshedAt && Date.now() - r.refreshedAt.getTime() > 2 * DAY
            ? "stale"
            : r.status,
        refreshedAt: r.refreshedAt,
        withheld: (r.events as Occasion[]).filter(
          (e) => e.status !== "confirmed",
        ).length,
      })),
    },
    { headers },
  );
}
export async function GET(_: Request, { params }: Context) {
  const { id } = await params;
  if (!(await permitted(id, false)))
    return new NextResponse(null, { status: 404 });
  return read(id);
}
export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  if (!(await permitted(id, true)))
    return new NextResponse(null, { status: 403 });
  let value;
  try {
    value = preferences(await request.json());
  } catch {
    return NextResponse.json(
      { error: "Check the country, subdivision and occasion names." },
      { status: 400 },
    );
  }
  const year = new Date().getUTCFullYear();
  const data = { preferences: value, market: value.market };
  await db.occasionPreference.upsert({
    where: { calendarId: id },
    create: { calendarId: id, ...data },
    update: data,
  });
  await queueYears(value.market, [year, year + 1]);
  return read(id);
}
