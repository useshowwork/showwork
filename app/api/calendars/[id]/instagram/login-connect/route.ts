import { canPreviewWorkspaceComments } from "@/lib/metaCommentScopes";
import { NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { createChannelOAuthState, channelOAuthCookieOptions } from "@/lib/channelOAuthState";
import { redirectWithinChannelFlow } from "@/lib/channelOAuthRedirect";
import { buildInstagramDirectLoginUrl, canPreviewInstagramLogin } from "@/lib/instagramDirectLogin";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const creator = await getCurrentCreator();
  if (!creator) return redirectWithinChannelFlow("/login");
  const { id } = await params;
  if (!canPreviewInstagramLogin(creator.id) || !(await hasCalendarPermission(creator.id, id, "channels.manage"))) {
    return NextResponse.json({ error: "Instagram Login preview is unavailable." }, { status: 403 });
  }

  const state = createChannelOAuthState("instagram-login", id, creator.id);
  const response = NextResponse.redirect(buildInstagramDirectLoginUrl(state.state, await canPreviewWorkspaceComments(id, creator.id)));
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(state.cookieName, state.nonce, channelOAuthCookieOptions("instagram-login", state.maxAge));
  return response;
}
