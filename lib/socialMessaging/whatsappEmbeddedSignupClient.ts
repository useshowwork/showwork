export type WhatsAppSignupConfig = { appId: string; configId: string; graphVersion: string };
type SignupDetails = { businessAccountId: string; phoneNumberId: string; signupCode: string };
const coexistenceExtras = {
  version: "v4",
  featureType: "whatsapp_business_app_onboarding",
  sessionInfoVersion: "3",
} as const;

type MetaSdk = {
  init: (options: { appId: string; version: string }) => void;
  login: (callback: (response: { authResponse?: { code?: string } } | undefined) => void, options: {
    config_id: string; response_type: "code"; override_default_response_type: true; extras: typeof coexistenceExtras;
  }) => void;
};

export function getWhatsAppSignupSdk() {
  return (window as Window & { FB?: MetaSdk }).FB;
}

export function launchWhatsAppSignup(sdk: MetaSdk, config: WhatsAppSignupConfig, signal: AbortSignal): Promise<SignupDetails> {
  return new Promise((resolve, reject) => {
    let signupCode: string | undefined;
    let assets: Omit<SignupDetails, "signupCode"> | undefined;
    let timer: number | undefined;
    function cleanup() {
      window.removeEventListener("message", receive);
      signal.removeEventListener("abort", abort);
      window.clearTimeout(timer);
    }
    function fail(message: string) { cleanup(); reject(new Error(message)); }
    function abort() { fail("WhatsApp setup was interrupted."); }
    function complete() {
      if (signupCode && assets) {
        cleanup();
        resolve({ ...assets, signupCode });
      }
    }
    function receive(event: MessageEvent) {
      if (event.origin !== "https://www.facebook.com" && event.origin !== "https://web.facebook.com") return;
      let message;
      try { message = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
      if (message?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (message.event === "CANCEL" || message.event === "ERROR") {
        fail("WhatsApp setup did not finish. You can try again.");
        return;
      }
      if (message.event !== "FINISH" && message.event !== "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") return;
      const businessAccountId: unknown = message.data?.waba_id;
      const phoneNumberId: unknown = message.data?.phone_number_id;
      if (typeof businessAccountId !== "string" || typeof phoneNumberId !== "string") {
        fail("Meta did not return a WhatsApp account and phone number. Select one number and try again.");
        return;
      }
      assets = { businessAccountId, phoneNumberId };
      complete();
    }

    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    window.addEventListener("message", receive);
    timer = window.setTimeout(() => fail("WhatsApp setup timed out. You can try again."), 15 * 60_000);
    try {
      sdk.init({ appId: config.appId, version: config.graphVersion });
      sdk.login(response => {
        signupCode = response?.authResponse?.code;
        if (!signupCode) fail("Meta authorization was closed or did not finish.");
        else complete();
      }, { config_id: config.configId, response_type: "code", override_default_response_type: true, extras: coexistenceExtras });
    } catch { fail("Could not open Meta authorization. You can try again."); }
  });
}

export function verifiedWhatsAppConnection(
  saved: { id: string; platformAccountId: string; whatsappBusinessAccountId: string | null; status: string;
    accessTokenExpiresAt: string | null; messagingWebhookError: string | null } | null,
  expected: { businessAccountId: string; phoneNumberId: string },
  connectionId: string,
) {
  return !!saved && !!connectionId && saved.id === connectionId && saved.status === "CONNECTED"
    && saved.platformAccountId === expected.phoneNumberId.trim()
    && saved.whatsappBusinessAccountId === expected.businessAccountId.trim()
    && !saved.messagingWebhookError
    && (!saved.accessTokenExpiresAt || Date.parse(saved.accessTokenExpiresAt) > Date.now());
}
