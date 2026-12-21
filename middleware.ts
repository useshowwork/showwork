import { NextRequest, NextResponse } from "next/server";

const ROOT_DOMAIN = "useshowwork.com";

/** Old and new portfolio hosts resolve to the same database-backed slug route. */
export function middleware(req: NextRequest) {
  if (process.env.NODE_ENV === "development" && process.env.SHOWWORK_READ_ONLY === "true") {
    const path = req.nextUrl.pathname;
    const host = req.headers.get("host");
    const origin = req.headers.get("origin");
    const session = path === "/api/auth/login" || path === "/api/auth/logout";
    const manualReply = /^\/api\/calendars\/[\w-]+\/reporting\/comments$/.test(path) &&
      origin === "http://" + host && req.headers.get("x-showwork-action") === "manual-reply";
    const safe = ["GET","HEAD"].includes(req.method) || ((session || manualReply) && req.method === "POST");
    if (!["localhost:3000","127.0.0.1:3000"].includes(host ?? "") || (origin && origin !== "http://" + host) ||
        !safe || /\/(cron|webhooks?|callback|connect|disconnect|refresh|sync|publish|send|verify-payment)(\/|$)/i.test(path))
      return NextResponse.json({error:"Local preview is read-only."},{status:403});
    return NextResponse.next();
  }
  if (req.nextUrl.pathname.startsWith("/api/") && !/^\/api\/calendars\/(?:[^/]+\/callback|instagram\/login-callback|channels\/[^/]+\/callback)$/.test(req.nextUrl.pathname)) return NextResponse.next();
  if(req.nextUrl.pathname.startsWith("/pulse/")){
    const response=NextResponse.next();
    response.headers.set("Referrer-Policy","no-referrer");
    response.headers.set("X-Robots-Tag","noindex, nofollow");
    response.headers.set("Content-Security-Policy","script-src 'self' 'unsafe-inline'"+(process.env.NODE_ENV==="development"?" 'unsafe-eval'":"")+"; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'");
    return response;
  }
  const capture = (response: NextResponse) => {
    const code = req.nextUrl.searchParams.get("ref")?.trim().toUpperCase();
    // Last explicit referral link wins for 30 days; signup validates active partner eligibility.
    if (code && /^[A-Z0-9]{6,32}$/.test(code)) response.cookies.set("showwork_referral", code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86400 });
    return response;
  };
  const authority = req.headers.get("host") || "";
  // Do not interpret forwarded hosts, arbitrary origins, nested hosts or malformed DNS labels as tenants.
  if (!/^[a-z\d.-]+(?::\d+)?$/i.test(authority)) return capture(NextResponse.next());
  const hostname = authority.replace(/:\d+$/, "").replace(/\.$/, "").toLowerCase();
  // A provider may require the apex callback even for a www session.
  // Retry only on the other first-party host. The handler still validates
  // the signed state, nonce, session and permissions before exchanging code.
  const callback = /^\/api\/calendars\/(instagram\/login-callback|(?:instagram|tiktok|channels\/(?:facebook|linkedin|x|tiktok-messaging))\/callback)$/.exec(req.nextUrl.pathname);
  if (callback && req.method === "GET" && [ROOT_DOMAIN, "www." + ROOT_DOMAIN].includes(hostname)
    && req.nextUrl.searchParams.has("state") && !req.nextUrl.searchParams.has("sw_host_retry")) {
    const channel = callback[1] === "instagram/login-callback" ? "instagram-login" : callback[1].split("/").at(-2);
    if (!req.cookies.has(`showwork_${channel}_oauth_state`)) {
      const alternate = new URL(req.nextUrl.pathname, hostname === ROOT_DOMAIN ? "https://www.useshowwork.com" : "https://useshowwork.com");
      alternate.search = req.nextUrl.search;
      alternate.searchParams.set("sw_host_retry", "1");
      return NextResponse.redirect(alternate, { status: 307, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    }
  }
  if ([ROOT_DOMAIN, `www.${ROOT_DOMAIN}`, "localhost", "127.0.0.1"].includes(hostname)) return capture(NextResponse.next());

  const suffix = hostname.endsWith(`.${ROOT_DOMAIN}`) ? `.${ROOT_DOMAIN}`
    : hostname.endsWith(".localhost") ? ".localhost" : null;
  if (!suffix) return capture(NextResponse.next());
  const slug = hostname.slice(0, -suffix.length);
  if (!/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(slug)) return capture(NextResponse.next());

  const path = req.nextUrl.pathname;
  // Keep shared assets and APIs at their actual routes, even when middleware is invoked directly.
  if (/^\/(?:_next|api|images)(?:\/|$)/.test(path)
    || /\.(?:ico|png|jpe?g|gif|svg|webp|avif|css|js|map|woff2?|ttf|otf|txt|xml|webmanifest)$/i.test(path)) return capture(NextResponse.next());

  const prefix = `/portfolio/${slug}`;
  if (path === prefix || path.startsWith(`${prefix}/`)) return capture(NextResponse.next());
  const url = req.nextUrl.clone();
  url.pathname = `${prefix}${path === "/" ? "" : path}`;
  return capture(NextResponse.rewrite(url));
}

export const config = {
  matcher: ["/api/:path*", "/((?!_next|api|favicon.ico|images).*)"],
};
