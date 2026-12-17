import { cookies } from "next/headers";
import { required, elevated, stepCookie } from "@/lib/intelligence/stepUp";
import Unlock from "@/components/intelligence/Unlock";
import { notFound } from "next/navigation";
import { getCurrentCreator } from "@/lib/auth";
import { rights } from "@/lib/intelligence/auth";
import Studio from "@/components/intelligence/Studio";
export const metadata = { title: "Showwork Intelligence" };
export const dynamic = "force-dynamic";
export default async function Intelligence() {
  const actor = await getCurrentCreator();
  if (!actor || actor.isDeactivated || !rights(actor.email).includes("view"))
    notFound();
  const jar = await cookies();
  if (
    required() &&
    !elevated(
      actor,
      jar.get("spotlite_session")?.value || "",
      jar.get(stepCookie)?.value || "",
    )
  )
    return <Unlock />;
  return <Studio profile={actor.email} roles={rights(actor.email)} />;
}
