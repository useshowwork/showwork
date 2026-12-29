import { publishingIntegrationInstalled, invokePublishingEntrypoint, assertLegacyPublishingAllowed } from "@/lib/publishing/applicationBoundary";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { db } from "@/lib/db";
import { channelReturnOrigin } from "@/lib/channelOAuthRedirect";
import { appUrl } from "@/lib/url";
import { upsertSocialConnection } from "@/lib/socialReporting";
import { canPreviewWorkspaceComments, hasMetaCommentAccess } from "@/lib/metaCommentScopes";
import { hasInstagramScope } from "@/lib/instagramLoginScopes";
import { subscribeMetaCommentAccount, subscribeMetaMessagingAccount } from "@/lib/socialMessaging/meta";
import {
  facebookPageSelectionCookieName,
  facebookPageSelectionCookieOptions,
  verifyFacebookPageSelection,
} from "@/lib/facebookPageSelection";
import { lockMetaAuthorization } from "@/lib/metaBusinessCallbacks";
import { getFacebookPages } from "@/lib/channelOAuth";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  /* canonical-integration-boundary */ if (publishingIntegrationInstalled()) { return await invokePublishingEntrypoint<never>("app/api/calendars/[id]/channels/facebook/select-page/route.ts#POST@16",Array.from(arguments)); } /* end-canonical-integration-boundary */

  const { id: calendarId } = await params;
  const settingsPath = `/dashboard/calendars/${calendarId}?view=channels`;

  const redirectWithClearedSelection = (url: string) => {
    const response = NextResponse.redirect(`${channelReturnOrigin(req, appUrl())}${url}`, 303);
    response.headers.set("Cache-Control", "no-store");

    response.cookies.set(facebookPageSelectionCookieName(), "", {
      ...facebookPageSelectionCookieOptions(0),
      maxAge: 0,
    });

    return response;
  };

  const creator = await getCurrentCreator();

  if (!creator) {
    return redirectWithClearedSelection("/login");
  }

  const calendar = await db.socialCalendar.findUnique({
    where: { id: calendarId },
    select: {
      id: true,
      managerId: true,
      instagramPageId: true,
      facebookPageId: true,
    },
  });

  if (!calendar || !(await hasCalendarPermission(creator.id, calendarId, "channels.manage"))) {
    return redirectWithClearedSelection(
      `${settingsPath}&facebookError=not_found`,
    );
  }

  const selection = verifyFacebookPageSelection(
    req.cookies.get(facebookPageSelectionCookieName())?.value,
  );

  if (!selection || selection.calendarId !== calendarId || selection.actorId !== creator.id) {
    return redirectWithClearedSelection(
      `${settingsPath}&facebookError=missing_state`,
    );
  }

  const formData = await req.formData();
  const pageId = formData.get("pageId");

  if (typeof pageId !== "string" || !pageId.trim()) {
    return redirectWithClearedSelection(
      `${settingsPath}&facebookError=no_page`,
    );
  }

  /*
   * Security boundary:
   * Never trust Page details submitted by the browser.
   *
   * The browser only submits a Page ID. The actual Page name and access
   * token must come from the signed HTTP-only selection state created
   * immediately after Meta OAuth.
   */
  let availablePages = selection.pages;
  let authorization = selection.metaAuthorization;
  if (availablePages.length === 0 && selection.userAccessToken) {
    try {
      const pageHints = [calendar.instagramPageId, calendar.facebookPageId].filter((v): v is string => !!v);
      const fetched = await getFacebookPages(selection.userAccessToken, pageHints);
      authorization ??= fetched.metaAuthorization;
      availablePages = fetched.map((p) => ({
        id: p.id,
        name: p.name,
        accessToken: p.access_token,
      }));
    } catch {
      return redirectWithClearedSelection(
        `${settingsPath}&facebookError=connection_failed`,
      );
    }
  }

  const page = availablePages.find(
    (candidate) => candidate.id === pageId,
  );

  if (!page) {
    return redirectWithClearedSelection(
      `${settingsPath}&facebookError=no_page`,
    );
  }

  try {
    const tokenExpiry = selection.userTokenExpiresAt
      ? new Date(selection.userTokenExpiresAt)
      : null;

    const authorizedAt = authorization ? new Date(authorization.authorizedAt) : null;
    const socialConnection = await upsertSocialConnection({ actorId: creator.id,
      calendarId, platform: "FACEBOOK", platformAccountId: page.id, accountName: page.name,
      accessToken: page.accessToken, accessTokenExpiresAt: tokenExpiry,
      tokenScopes: selection.grantedPermissions.join(","),
      metaAuthorizationAppId: authorization?.appId ?? null,
      metaAuthorizationSubjectId: authorization?.subjectId ?? null,
      metaAuthorizedAt: authorizedAt,
    }, db, async tx => {
      if (authorization && authorizedAt) await lockMetaAuthorization(tx, authorization.appId, authorization.subjectId, authorizedAt);
      await tx.socialCalendar.update({
        where: { id: calendarId },
        data: { facebookPageId: page.id, facebookPageName: page.name, facebookAccessToken: page.accessToken,
          facebookTokenExpiresAt: tokenExpiry, facebookConnectedAt: new Date() },
      });
    });

    // The Page is already committed. Report delivery setup separately.
    let messaging = false;
    try {
      await subscribeMetaMessagingAccount(page.id, page.accessToken, "FACEBOOK");
      messaging = true;
    } catch {
      console.warn("Facebook messaging subscription failed", { calendarId });
    }
    await db.socialConnection.updateMany({
      where: { id: socialConnection.id, status: "CONNECTED", accessToken: page.accessToken },
      data: {
        messagingWebhookSubscribedAt: messaging ? new Date() : null,
        messagingWebhookError: messaging ? null : "Refresh Facebook permissions to enable message delivery.",
      },
    }).catch(() => { messaging = false; });

    try {
      if (await canPreviewWorkspaceComments(calendarId, creator.id) && hasMetaCommentAccess(socialConnection)) {
        await subscribeMetaCommentAccount(page.id, page.accessToken, "FACEBOOK", false, hasInstagramScope(socialConnection.tokenScopes, "pages_messaging"));
      }
    } catch {
      console.warn("Facebook comment webhook subscription deferred", { calendarId });
    }

    return redirectWithClearedSelection(
      `${settingsPath}&facebookConnected=true${messaging ? "" : "&facebookError=messaging_pending"}`,
    );
  } catch {
    console.error("Facebook Page selection failed", { calendarId });

    return redirectWithClearedSelection(
      `${settingsPath}&facebookError=connection_failed`,
    );
  }
}