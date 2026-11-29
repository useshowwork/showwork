import { canPreviewWorkspaceComments } from "@/lib/metaCommentScopes";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { db } from "@/lib/db";
import { channelOAuthCookieOptions, verifyChannelOAuthState } from "@/lib/channelOAuthState";
import { canPreviewInstagramLogin, exchangeInstagramDirectLogin, InstagramDirectLoginError } from "@/lib/instagramDirectLogin";
import { appUrl } from "@/lib/url";

export async function GET(request: NextRequest) {
  const cookie = "showwork_instagram-login_oauth_state";
  const redirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, appUrl() || request.nextUrl.origin));
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(cookie, "", channelOAuthCookieOptions("instagram-login", 0));
    return response;
  };
  const actor = await getCurrentCreator();
  if (!actor) return redirect("/login");
  const calendarId = verifyChannelOAuthState("instagram-login", request.nextUrl.searchParams.get("state"), request.cookies.get(cookie)?.value, actor.id);
  if (!calendarId) return redirect("/dashboard/calendars");
  const settings = `/dashboard/calendars/${encodeURIComponent(calendarId)}?view=channels`;
  if (!canPreviewInstagramLogin(actor.id) || !(await hasCalendarPermission(actor.id, calendarId, "channels.manage"))) {
    return redirect(`${settings}&instagramError=not_found`);
  }
  const code = request.nextUrl.searchParams.get("code");
  if (!code || request.nextUrl.searchParams.has("error")) return redirect(`${settings}&instagramError=denied`);

  try {
    const authorizedAt = new Date();
    const account = await exchangeInstagramDirectLogin(code, await canPreviewWorkspaceComments(calendarId, actor.id));
    const data = { ...account, authorizedAt, actorId: actor.id, confirmBy: new Date(Date.now() + 10 * 60 * 1000) };
    const pending = await db.instagramLoginConnection.upsert({
      where: { calendarId_slot: { calendarId, slot: "PENDING" } },
      create: { calendarId, slot: "PENDING", ...data },
      update: { ...data, id: crypto.randomUUID() },
      select: { id: true },
    });
    return redirect(`${settings}&instagramLoginAttempt=${pending.id}`);
  } catch (error) {
    if (error instanceof InstagramDirectLoginError) {
      console.error("Instagram Login provider request failed", { stage: error.stage, status: error.status });
      return redirect(`${settings}&instagramError=direct_${error.stage}_failed`);
    }
    console.error("Instagram Login preview callback failed.");
    return redirect(`${settings}&instagramError=connection_failed`);
  }
}
