import UiSymbol from "@/components/ui/UiSymbol";
import { Target, Flame, UserCheck, Users } from "lucide-react";
import styles from "./ReportingLeadMetrics.module.css";

type LeadTotals = {total:number;acquired?:{value:number|null;delta?:number|null;percent?:number|null;basis?:string;note?:string};hotCount:number|null;customers:number|null;historyStartedAt?:string|null;milestoneCountsAvailable?:boolean;milestoneBasis?:"period"|"tracked-period"|"current"|"unavailable"};
export default function ReportingLeadMetrics({leads,onOpen}:{leads:LeadTotals;onOpen?:()=>void}) {
  const basis=leads.milestoneBasis || (leads.milestoneCountsAvailable === false ? "unavailable" : "period");
  const current=basis === "current";
  const tracked=basis === "tracked-period";
  const trackingDate=leads.historyStartedAt ? new Date(leads.historyStartedAt).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"}) : null;
  return <section className={styles.section} aria-label="Lead and customer analytics">
    <header><div><h3>Leads &amp; customers</h3><p>Track lead acquisition, qualification and recorded customer conversions.</p></div>{onOpen && <button type="button" onClick={onOpen}>View leads <UiSymbol name="right" /></button>}</header>
    <div className={styles.grid}>{[
      {label:"New leads",value:leads.acquired?.value ?? null,description:"Created during the selected period",icon:Target,tone:"blue"},
      {label:"Total leads",value:leads.total,description:"Total leads in the reporting scope",icon:Users,tone:"blue"},
      {label:current ? "Current hot leads" : "Hot leads",value:leads.hotCount,description:current ? "Currently hot and still open" : tracked ? "Recorded hot-lead changes within this period" : "Marked hot during the selected period",icon:Flame,tone:"orange"},
      {label:current ? "Current customers" : "Converted customers",value:leads.customers,description:current ? "Leads currently marked as customers" : tracked ? "Recorded conversions within this period" : "Marked as customers during the selected period",icon:UserCheck,tone:"green"},
    ].map(({label,value,description,icon:Icon,tone})=><article key={label} className={styles.card} data-tone={tone}>
      <div><span className={styles.icon}><Icon size={18} aria-hidden="true"/></span><h4>{label}</h4></div>
      <strong>{value == null ? "—" : value.toLocaleString()}</strong>
      <p>{value == null ? "Data unavailable" : description}</p>
      {label === "New leads" && leads.acquired?.delta != null && (
        <div className={styles.acquisitionTrend}
          data-positive={leads.acquired.delta > 0}
          data-negative={leads.acquired.delta < 0}>
          {leads.acquired.delta > 0 ? "+" : ""}
          {leads.acquired.delta.toLocaleString()}
          {leads.acquired.percent != null &&
            ` (${leads.acquired.percent > 0 ? "+" : ""}${leads.acquired.percent.toFixed(1)}%)`}
          <small>{leads.acquired.basis || "Recorded comparison"}</small>
        </div>
      )}
    </article>)}</div>
    <div className={styles.conversionContext}>
      <strong>Understanding your conversion data</strong>
      <p>Lead creation and customer conversion are separate milestones.
        Customers converted during this period may have been acquired earlier.
        These figures do not represent a cohort conversion rate or verified
        revenue attribution.</p>
      {leads.acquired?.note && <p>{leads.acquired.note}</p>}
    </div>
    {basis === "current" && <p className={styles.historyNote}>Hot leads and customers show your current pipeline totals, filtered by channel. Conversion-date tracking is not active yet, so these two totals are not filtered by date.</p>}
    {tracked && <p className={styles.historyNote}>Showing recorded hot-lead changes and conversions from {trackingDate} within your selected period. Earlier stage-change dates are unavailable.</p>}
    {basis === "unavailable" && <p className={styles.historyNote}>{trackingDate ? `Stage-change tracking started ${trackingDate}. This period is before tracking began.` : "Stage-change dates are unavailable for this period."} Earlier stage-change dates are unavailable; new-lead counts still use creation dates.</p>}

  </section>;
}
