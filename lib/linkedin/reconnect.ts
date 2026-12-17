/** Retain existing member analytics and organization scopes on a permitted reconnect. */
export function linkedInReconnectOptions(
  params: URLSearchParams,
  currentLinkedIn?: {
    platformAccountId: string;
    tokenScopes: string | null;
  } | null,
) {
  return {
    linkedInAnalytics:
      params.get("analytics") === "true" ||
      !!currentLinkedIn?.tokenScopes
        ?.split(/[\s,]+/)
        .includes("r_member_postAnalytics"),
    linkedInPages:
      params.get("pages") === "true" ||
      !!currentLinkedIn?.platformAccountId.startsWith("urn:li:organization:"),
  };
}
