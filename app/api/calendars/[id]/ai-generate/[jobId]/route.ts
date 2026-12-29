import { databaseUnavailable, retryDatabaseRead } from "@/lib/databaseAvailability";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { db } from "@/lib/db";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; jobId: string }> }) {
  try { return await retryDatabaseRead(async () => {
  const creator = await getCurrentCreator({ throwOnDatabaseUnavailable: true });
  if (!creator) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, jobId } = await params;
  if (!(await hasCalendarPermission(creator.id, id, "ai.generate"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const job = await db.aiGenerationJob.findFirst({ where: { id: jobId, calendarId: id, creatorId: creator.id } });
  if (!job) return NextResponse.json({ error: "Generation not found" }, { status: 404 });
  if (job.status === "COMPLETED" || job.status === "FAILED") {
    const result = job.result;
    const valid = result !== null && typeof result === "object" && !Array.isArray(result);
    if (!valid) return NextResponse.json({
      error: "The AI worker did not return a valid result. Check your drafts before retrying. The server administrator should update and restart the AI generation worker.",
      code: "AI_WORKER_RESULT_MISSING",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
    const status = job.status === "FAILED"
      ? (job.httpStatus && job.httpStatus >= 400 && job.httpStatus <= 599 ? job.httpStatus : 500)
      : (job.httpStatus && job.httpStatus >= 200 && job.httpStatus < 300 ? job.httpStatus : 200);
    const { checkpoint: _private, ...summary } = result;
    return NextResponse.json(summary, { status, headers: { "Cache-Control": "no-store" } });
  }
  const progressAt = (job.status === "RUNNING" || job.status === "PROCESSING") ? (job.startedAt ?? job.createdAt) : job.createdAt;
  if (Date.now() - progressAt.getTime() > 16 * 60_000) {
    return NextResponse.json({ error: "Generation was interrupted. Check your drafts before trying again." }, { status: 504 });
  }
  const progress = job.result && typeof job.result === "object" && !Array.isArray(job.result) && job.result.inProgress
    ? { stage: job.result.stage, completedCount: job.result.completedCount, totalCount: job.result.totalCount } : null;
  return NextResponse.json({ jobId, status: job.status, progress }, { status: 202, headers: { "Cache-Control": "no-store" } });
  }); } catch(error) {
    if (!databaseUnavailable(error)) throw error;
    console.warn("DATABASE_TEMPORARILY_UNAVAILABLE", { endpoint: "ai_generation_status", code: (error as {code?:string}).code });
    return NextResponse.json({code:"DATABASE_TEMPORARILY_UNAVAILABLE",error:"The database is temporarily unavailable. Please wait; this does not mean your generation failed."},{status:503,headers:{"Retry-After":"15","Cache-Control":"no-store, private"}});
  }

}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; jobId: string }> }) {
  const creator = await getCurrentCreator();
  if (!creator) return NextResponse.json({error:"Unauthorized"},{status:401});
  const {id,jobId} = await params;
  if (!await hasCalendarPermission(creator.id,id,"ai.generate"))
    return NextResponse.json({error:"Forbidden"},{status:403});
  const body = await req.json().catch(()=>null);
  if (body?.action !== "resume" || req.headers.get("sec-fetch-site")==="cross-site")
    return NextResponse.json({error:"Invalid action"},{status:400});
  const job = await db.aiGenerationJob.findFirst({where:{id:jobId,calendarId:id,creatorId:creator.id,status:"FAILED"}});
  const result = job?.result;
  if (!job?.request || !result || typeof result !== "object" || Array.isArray(result) ||
      result.canResume !== true || !result.checkpoint)
    return NextResponse.json({error:"This generation cannot be resumed. Check your drafts first."},{status:409});
  const {resumeGeneration} = await import("@/lib/aiGenerationJobs");
  return resumeGeneration(job,result.checkpoint);
}
