import { notFound, redirect } from "next/navigation";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { canPreviewInstagramLogin } from "@/lib/instagramDirectLogin";
import InstagramLoginPreview from "@/components/calendars/InstagramLoginPreview";
import PlatformBrandIcon from "@/components/calendars/PlatformBrandIcon";

export default async function ConfirmInstagramPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ attempt?: string; error?: string }>;
}) {
  const { id } = await params;
  const { attempt, error } = await searchParams;
  const actor = await getCurrentCreator();
  if (!actor) redirect("/login");
  if (!canPreviewInstagramLogin(actor.id) || !(await hasCalendarPermission(actor.id, id, "channels.manage"))) notFound();

  return (
    <main className="grid min-h-dvh place-items-center bg-[#F4F8FD] p-5">
      <section aria-labelledby="instagram-confirm-title" className="w-full max-w-md rounded-2xl border border-[#DCE5F2] bg-white p-6 sm:p-8">
        <PlatformBrandIcon platform="INSTAGRAM" size={32} />
        <h1 id="instagram-confirm-title" className="mt-4 text-xl font-semibold text-[#173455]">Connect Instagram</h1>
        <InstagramLoginPreview calendarId={id} confirmation={{ attempt, error }} />
      </section>
    </main>
  );
}
