export default function ChannelInterrupted() {
  return (
    <main className="mx-auto max-w-lg space-y-5 px-6 py-16">
      <h1 className="text-2xl font-semibold">We couldn’t verify this sign-in</h1>
      <p>The session may have expired or opened in another browser. This attempt didn’t change your connections.</p>
      <p>Open Showwork in Safari or Chrome, sign in and go to Channels in your workspace. Start again and stay in that browser until you select your Facebook Page or confirm your Instagram account.</p>
      <a className="inline-block rounded-xl bg-blue-600 px-5 py-3 text-white" href="/dashboard/calendars">Return to workspaces</a>
    </main>
  );
}
