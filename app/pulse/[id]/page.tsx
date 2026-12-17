"use client";
import {useParams} from "next/navigation";
import {useState,useEffect} from "react";
import {countries} from "@/lib/intelligence/profile";
import {readAnswers,type Survey} from "@/lib/intelligence/pulse";
import Questions from "@/components/intelligence/Questions";
export default function PublicPulse(){
 const {id}=useParams<{id:string}>(),url="/api/pulse/"+encodeURIComponent(id);
 const [data,set]=useState<{survey:Survey;proof:string;issued:number}>(),[message,say]=useState(""),[receipt,save]=useState(""),[busy,wait]=useState(false);
 useEffect(()=>{set(undefined);say("");save("");const abort=new AbortController();fetch(url,{signal:abort.signal,cache:"no-store"}).then(async r=>{if(r.ok)set(await r.json());else say("This study is not accepting responses.")}).catch(()=>{if(!abort.signal.aborted)say("Unable to load this study.")});return ()=>abort.abort()},[url]);
 async function submit(body:object){
 wait(true);say("");
 try{
 const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const result=await res.json();
 if(!res.ok)return say(result.error||"Unable to save. Please check your answers.");
 if(result.receipt){save(result.receipt);say("Response recorded. Save this private code to withdraw later.");}
 else{save("");say("Any matching response has been removed.")}
 }catch{say("Unable to reach Showwork. Please try again.")}finally{wait(false)}
 }
 const s=data?.survey;
 return <main className="mx-auto max-w-2xl space-y-5 p-6 text-slate-800"><b className="text-blue-700">Showwork Intelligence / Pulse</b>
 {s&&data&&!receipt&&<form className="space-y-4" onSubmit={e=>{
 e.preventDefault();const form=new FormData(e.currentTarget);
 const key="pulse-"+id;
 let device=crypto.randomUUID() as string;
 try{device=localStorage.getItem(key)||device;localStorage.setItem(key,device)}catch{}
 void submit({answers:readAnswers(s.questions,form),consent:form.has("consent"),website:form.get("website"),country:form.get("country"),city:form.get("city"),device,proof:data.proof,issued:data.issued})
 }}>
 <h1 className="text-3xl font-bold">{s.title}</h1><p>{s.target.topic} · Closes {s.ends}</p>
 <p className="text-sm">Participation is voluntary. Showwork uses responses for internal grouped research for up to 90 days. No account is needed. We store a survey-specific browser identifier to limit repeat entries. Do not include contact details or sensitive information. Use your private code here to delete a response. Already downloaded reports cannot be recalled.</p>
 <input hidden name="website" autoComplete="off"/>
 <label className="block">Country<select className="block w-full rounded-lg border p-3" name="country" required defaultValue={s.target.country||""}><option value="">Choose country</option>{Object.entries(countries).filter(([k])=>!s.target.country||s.target.country===k).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="block">City<input className="block w-full rounded-lg border p-3" name="city" maxLength={80} required defaultValue={s.target.city} readOnly={!!s.target.city}/></label>
 <Questions questions={s.questions}/>
 <label className="block"><input type="checkbox" name="consent" required/> I meet the study location requirements and agree to this research use.</label>
 <button disabled={busy} className="rounded-xl bg-[#2262dc] px-5 py-3 text-white">Submit response</button></form>}
 <div role="status">{message}{receipt&&<code className="block break-all select-all">{receipt}</code>}</div>
 <details><summary>Withdraw a response</summary><form onSubmit={e=>{e.preventDefault();void submit({withdraw:new FormData(e.currentTarget).get("code")})}}><input className="my-3 block w-full border p-3" required placeholder="Private withdrawal code" key={receipt} defaultValue={receipt} name="code" pattern="[a-f0-9]{64}"/><button disabled={busy}>Delete my response</button></form></details>
 </main>
}
