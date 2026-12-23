"use client";
import { useState } from "react";
import { ArrowUpRight, Download, ImageIcon } from "lucide-react";
import type {Report} from "./CalendarReportingPanel";
import PlatformBrandIcon from "./PlatformBrandIcon";
import s from "./ReportingOverview.module.css";

type Post=Report["accountPosts"][number];
type Field="reach"|"followers";
const format=(n:number|null|undefined)=>n==null?"—":n.toLocaleString();
const date=(d:string)=>new Date(d).toLocaleDateString("en-GB",{month:"short",day:"numeric",timeZone:"UTC"});
const accounts=(r:Report)=>r.connections.filter(c=>c.status==="CONNECTED"&&c.platform!=="YOUTUBE");
export function series(r:Report,key:Field,previous=false) {
 const period=previous?r.comparisonPeriod:r.period;
 const rows=new Map<string, number[]>();
 for(const c of accounts(r)){
 const seen=new Set<string>();
 for(const item of (previous?c.previousObservations:c.accountMetricSnapshots)??[]){
 const day=item.snapshotDate.slice(0,10),n=item[key];
 if(n==null||seen.has(day))continue;
 seen.add(day);rows.set(day,[...(rows.get(day)??[]),n])
 }}
 const result=[];
 for(let t=Date.parse(period.start.slice(0,10));t<=Date.parse(period.end.slice(0,10));t+=86400000){
 const day=new Date(t).toISOString().slice(0,10), values=rows.get(day);
 result.push({day,value:values?.reduce((a,b)=>a+b)??null,count:values?.length??0})
 }
 return result;
}
export function PerformanceChart({report,field="reach"}:{report:Report;field?:Field}){
 const [hover,setHover]=useState<number|null>(null),[compare,setCompare]=useState(true);
 const current=series(report,field),previous=report.advancedAccess?series(report,field,true):[];
 const available=previous.some(i=>i.value!=null);
 const lines=compare&&available?[current,previous]:[current];
 const count=current.length, max=Math.max(1,...lines.flat().map(i=>i.value??0));
 const x=(i:number)=>count===1?300:i*600/(count-1),y=(v:number)=>152-v*144/max;
 const title=field==="reach"?"Daily reach":"Follower history";
 const cursor=hover!=null&&current[hover]?hover:null;
 const latest=current.filter(i=>i.value!=null).at(-1);
 return <section className={s.box}><div className={s.heading}><h3>{title}</h3>{available&&<label title="Align dates by day of each period"><input type="checkbox" checked={compare} onChange={()=>setCompare(!compare)}/> Previous period</label>}</div>
 {!latest?<p className={s.empty}>No {field==="reach"?"daily reach":"follower"} observations for these dates.</p>:<>
 <div className={s.legend}><span>{date(current[0].day)} – {date(current[count-1].day)}</span>{available&&compare&&<span>{date(previous[0].day)} – {date(previous.at(-1)!.day)}</span>}</div>
 <div className={s.plot}>
 <div className={s.axis}>{[max,max/2,0].map(n=><span key={n}>{Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1}).format(n)}</span>)}</div>
 <div className={s.graph} onPointerMove={e=>{const rect=e.currentTarget.getBoundingClientRect();setHover(Math.round((e.clientX-rect.left)/rect.width*(count-1)))}} onPointerLeave={()=>setHover(null)}>
 <svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
 {[8,44,80,116,152].map(v=><path key={v} d={`M0 ${v}H600`} stroke="#edf0f5"/>)}
 {lines.map((line,j)=><g key={j} stroke={j?"#96a6bf":"#2262dc"} fill={j?"#96a6bf":"#2262dc"}>
 <path fill="none" strokeWidth={j?1.6:2.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeDasharray={j?"5 5":undefined} d={line.map(({value:v},i)=>v==null?"":(line[i-1]?.value!=null?"L":"M")+x(i)+" "+y(v)).join(" ")}/>
 {line.map(({value:v},i)=>v!=null&&(cursor===i||line[i+1]?.value==null||line[i-1]?.value==null)?<circle key={i} cx={x(i)} cy={y(v)} r={cursor===i?4:2.5}/>:null)}
 </g>)}
 {cursor!=null&&<path d={`M${x(cursor)} 0v160`} stroke="#91a4bc" strokeDasharray="3 3"/>}
 </svg>
 <input type="range" aria-label={title} min={0} max={count-1} value={cursor??0} onFocus={()=>setHover(0)} onBlur={()=>setHover(null)} onChange={e=>setHover(+e.target.value)} aria-valuetext={lines.map(line=>{const a=line[cursor??0];return a?a.day+" "+(a.value??"unavailable"):""}).join(", ")}/>
 {cursor!=null&&<div role="tooltip" className={s.tip} style={{left:x(cursor)/6+"%",transform:cursor>=count/2?"translateX(-100%)":undefined}}>{lines.map((line,j)=>{const item=line[cursor];return item?<div key={j}>{date(item.day)} · {item.count} reporting <strong>{format(item.value)}</strong></div>:null})}</div>}
 </div></div>
 <div className={s.ticks}>{current.filter((_,i)=>i===0||i===count-1||(count>5&&i%Math.ceil(count/4)===0&&i<count-2)).map(i=><span key={i.day}>{date(i.day)}</span>)}</div>
 <small>Observed accounts only · Gaps indicate missing data</small></>}
 </section>
}
export function ChannelList({report,field="reach"}:{report:Report;field?:Field}){
 const list=accounts(report).map(c=>({c,item:c.accountMetricSnapshots.find(a=>a[field]!=null)})).sort((a,b)=>(b.item?.[field]??-1)-(a.item?.[field]??-1));
 const max=Math.max(1,...list.map(a=>a.item?.[field]??0));
 return <section className={s.box}><div className={s.heading}><h3>Channels</h3><small>{field==="reach"?"Latest daily reach":"Latest followers"}</small></div>
 {list.length===0&&<p className={s.empty}>No connected accounts in this view.</p>}
 <div className={s.scroll}>{list.map(({c,item})=><div key={c.id} className={s.row}><PlatformBrandIcon platform={c.platform} size={21}/><div><b>{c.username||c.accountName||c.platform}</b><small>{item?date(item.snapshotDate):"No observation"}</small>{item&&<div className={s.bar}><div style={{width:(item[field]!/max*100)+"%"}}/></div>}</div><strong>{format(item?.[field])}</strong></div>)}</div></section>
}
export function Thumbnail({report,post}:{report:Report;post:Post}){
 const [failed,setFailed]=useState(false);
 const linked=report.posts.find(p=>p.platform===post.platform&&((p.platformPostId===post.platformPostId&&p.connection?.id===post.connectionId)||(post.permalink&&p.permalink===post.permalink)));
 const asset=linked?.calendarPost.assets.find(a=>a.previewUrl&&/image|photo/i.test(a.mediaType));
 const url=asset?.previewUrl;
 return <span className={s.thumb}>{url&&!failed?<img src={url} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<ImageIcon size={16}/>}<i><PlatformBrandIcon platform={post.platform} size={15}/></i></span>
}
export function Winners({report,posts,open}:{report:Report;posts:Post[];open:()=>void}){
 return <section className={s.box}><div className={s.heading}><h3>Top content</h3><button type="button" onClick={open}>View all <ArrowUpRight size={14}/></button></div><small>Lifetime engagements · Published in this period</small>
 {posts.length===0&&<p className={s.empty}>No measured posts in this period.</p>}
 {posts.map(post=><div key={post.id} className={s.row}><Thumbnail report={report} post={post}/><div><b>{post.caption||post.postType||"Published post"}</b><small>{date(post.publishedAt)} · {post.username||post.accountName||post.platform}</small></div><strong>{format(post.engagement)}</strong>{post.permalink&&<a href={post.permalink} target="_blank" rel="noopener noreferrer" aria-label="Open original post"><ArrowUpRight size={16}/></a>}</div>)}</section>
}
export function exportRows(report:Report,scope:string){
 const rows=[["Showwork",scope||"All channels",report.period.start,report.period.end],["Comparison",report.comparisonPeriod.start,report.comparisonPeriod.end],["Metric","Value","Change","Basis","Notes"],...Object.entries(report.performance).filter(([,m])=>m.value!=null).map(([k,m])=>[k,m.value,m.delta,m.basis,m.note]),[],["Published","Channel","Account","Caption","Lifetime reach","Lifetime views","Lifetime engagements","Likes","Comments","Shares","Saves","Source"],...report.accountPosts.map(p=>[p.publishedAt,p.platform,p.username||p.accountName,p.caption,p.reach,p.views,p.engagement,p.likes,p.comments,p.shares,p.saves,p.permalink])];
 return rows.map(row=>row.map(v=>{const str=String(v??"");return '"'+(typeof v==="string"&&/^\s*[=+@-]/.test(str)?"'":"")+str.replaceAll('"','""')+'"'}).join(",")).join("\r\n")
}
export function ExportButton({report,scope}:{report:Report;scope:string}){
 return <button type="button" className={s.export} title="Download performance and posts as CSV" onClick={()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\uFEFF",exportRows(report,scope)],{type:"text/csv;charset=utf-8"}));a.download="Showwork-"+report.period.start.slice(0,10)+"-"+report.period.end.slice(0,10)+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}}><Download size={15}/>Export</button>
}
