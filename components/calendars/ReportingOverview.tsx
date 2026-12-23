"use client";
import { useState } from "react";
import { ArrowUpRight, Download, ImageIcon, ChevronDown, FileText, FileSpreadsheet } from "lucide-react";
import type {Report} from "./CalendarReportingPanel";
import PlatformBrandIcon from "./PlatformBrandIcon";
import s from "./ReportingOverview.module.css";

type Post=Report["accountPosts"][number];
type Field="reach"|"followers";
type ChartField=Field|"views"|"engagement";

const chartLabels: Record<ChartField,string> = {
  reach: "Daily account reach",
  followers: "Follower history",
  views: "Recorded views",
  engagement: "Recorded engagement"
};
const format=(n:number|null|undefined)=>n==null?"—":n.toLocaleString();
const date=(d:string)=>new Date(d).toLocaleDateString("en-GB",{month:"short",day:"numeric",timeZone:"UTC"});
const accounts=(r:Report)=>r.connections.filter(c=>c.status==="CONNECTED"&&c.platform!=="YOUTUBE");
export function series(
  r:Report,
  key:ChartField,
  previous=false,
  accountId?:string
) {
 if((key==="views" || key==="engagement") && !accountId) return [];
 if(previous && key!=="reach" && key!=="followers") return [];
 const period=previous?r.comparisonPeriod:r.period;
 const rows=new Map<string, number[]>();
 for(const c of accounts(r).filter(
   account=>!accountId || account.id===accountId
 )){
 const seen=new Set<string>();
 for(const item of (previous?c.previousObservations:c.accountMetricSnapshots)??[]){
 const day=item.snapshotDate.slice(0,10);
 const n=key in item
   ? (item as Partial<Record<ChartField,number|null>>)[key]
   : null;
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

type PostMetric =
  | "views"
  | "engagement"
  | "reach"
  | "impressions"
  | "likes"
  | "comments"
  | "shares"
  | "saves";

const postMetricLabels: Record<PostMetric, string> = {
  views: "Video views",
  engagement: "Engagements",
  reach: "Reach",
  impressions: "Impressions",
  likes: "Likes",
  comments: "Comments",
  shares: "Shares",
  saves: "Saves"
};

function PostPerformanceChart({
  report,
  accountId
}: {
  report: Report;
  accountId: string;
}) {
  const [selected, setSelected] =
    useState<PostMetric>("views");

  const [active, setActive] =
    useState<string | null>(null);

  const posts = report.accountPosts.filter(
    post => post.connectionId === accountId
  );

  const available = (
    Object.keys(postMetricLabels) as PostMetric[]
  ).filter(metric =>
    posts.some(post => post[metric] != null)
  );

  const metric = available.includes(selected)
    ? selected
    : available[0];

  const measured = metric
    ? posts.filter(post => post[metric] != null)
        .sort((a, b) =>
          Date.parse(a.publishedAt) -
          Date.parse(b.publishedAt)
        )
    : [];

  const visible = measured.slice(-12);

  const max = Math.max(
    1,
    ...visible.map(post => post[metric] ?? 0)
  );

  const total = measured.reduce(
    (sum, post) => sum + (post[metric] ?? 0),
    0
  );

  const activePost = visible.find(
    post => post.id === active
  );

  if (!metric) {
    return (
      <div className={s.premiumEmpty}>
        <ImageIcon size={26}/>
        <strong>No measured content yet</strong>
        <p>
          Performance will appear when this account
          provides post statistics for the selected dates.
        </p>
      </div>
    );
  }

  return (
    <div className={s.postPerformance}>
      <div className={s.chartReadout}>
        <div>
          <small>Lifetime · measured posts</small>
          <strong>{format(total)}</strong>
          <span>{postMetricLabels[metric]}</span>
        </div>

        <select
          className={s.metricSelect}
          aria-label="Post performance metric"
          value={metric}
          onChange={event => {
            setSelected(event.target.value as PostMetric);
            setActive(null);
          }}
        >
          {available.map(key => (
            <option key={key} value={key}>
              {postMetricLabels[key]}
            </option>
          ))}
        </select>
      </div>

      <div className={s.postPlot}>
        <div className={s.postAxis}>
          {[max, max / 2, 0].map((value, index) => (
            <span key={index}>
              {Intl.NumberFormat("en", {
                notation: "compact",
                maximumFractionDigits: 1
              }).format(value)}
            </span>
          ))}
        </div>

        <div className={s.postBars}>
          {visible.map(post => (
            <button
              key={post.id}
              type="button"
              className={s.postBarButton}
              data-active={active === post.id}
              aria-label={
                `${post.caption || "Published post"}: ` +
                `${format(post[metric])} ` +
                postMetricLabels[metric]
              }
              onMouseEnter={() => setActive(post.id)}
              onFocus={() => setActive(post.id)}
              onClick={() => setActive(post.id)}
            >
              <span className={s.postBarTrack}>
                <span
                  className={s.postBarFill}
                  style={{
                    height:
                      ((post[metric] ?? 0) / max * 100)
                      + "%"
                  }}
                />
              </span>
              <span className={s.postBarDate}>
                {date(post.publishedAt)}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div
        className={s.postSelection}
        aria-live="polite"
      >
        {activePost ? (
          <>
            <Thumbnail
              report={report}
              post={activePost}
            />
            <div>
              <b>
                {activePost.caption ||
                  "Published post"}
              </b>
              <small>
                {date(activePost.publishedAt)}
                {" · "}
                {postMetricLabels[metric]}
              </small>
            </div>
            <strong>
              {format(activePost[metric])}
            </strong>
            {activePost.permalink && (
              <a
                href={activePost.permalink}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View original post"
              >
                <ArrowUpRight size={17}/>
              </a>
            )}
          </>
        ) : (
          <small>
            Select a bar to explore the original post.
          </small>
        )}
      </div>

      <div className={s.chartCoverage}>
        <small>
          {measured.length} of {posts.length}
          {" "}posts measured
        </small>
        <small>
          Showing latest {visible.length} measured posts
        </small>
        <small>
          Values are lifetime totals, grouped by
          publication date, not daily activity.
        </small>
      </div>
    </div>
  );
}

export function PerformanceChart({
  report,
  field = "reach"
}: {
  report: Report;
  field?: Field;
}) {
  const [hover, setHover] =
    useState<number | null>(null);

  const [compare, setCompare] = useState(true);

  const [selected, setSelected] =
    useState<ChartField>(field);

  const [selectedAccount, setSelectedAccount] =
    useState("");

  const [mode, setMode] =
    useState<"auto" | "posts" | "history">("auto");

  const eligible = accounts(report);

  const account =
    eligible.find(a => a.id === selectedAccount)
    || eligible.find(a =>
      report.accountPosts.some(
        p => p.connectionId === a.id &&
          (p.views != null || p.engagement != null)
      )
    )
    || eligible[0];

  const accountId = account?.id;

  const historicalMetrics = (
    Object.keys(chartLabels) as ChartField[]
  ).filter(key =>
    account?.accountMetricSnapshots.some(
      item => item[key] != null
    )
  );

  const hasPosts = report.accountPosts.some(
    post => post.connectionId === accountId &&
      Object.keys(postMetricLabels).some(
        key => post[key as PostMetric] != null
      )
  );

  const showPosts = field !== "followers" &&
    (
      mode === "posts" ||
      (mode === "auto" && hasPosts)
    );

  const activeField = field === "followers"
    ? "followers"
    : historicalMetrics.includes(selected)
      ? selected
      : historicalMetrics[0] || selected;

  const current = accountId
    ? series(report, activeField, false, accountId)
    : [];

  const previous =
    report.advancedAccess && accountId
      ? series(report, activeField, true, accountId)
      : [];

  const available = previous.some(
    item => item.value != null
  );

  const lines = compare && available
    ? [current, previous]
    : [current];

  const count = current.length;

  const max = Math.max(
    1,
    ...lines.flat().map(item => item.value ?? 0)
  );

  const x = (i: number) =>
    count <= 1 ? 300 : i * 600 / (count - 1);

  const y = (value: number) =>
    152 - value * 144 / max;

  const latest = current.filter(
    item => item.value != null
  ).at(-1);

  const observedDays = current.filter(
    item => item.value != null
  ).length;

  const cursor = hover != null && current[hover]
    ? hover
    : null;

  return (
    <section className={`${s.box} ${s.premiumChart}`}>
      <div className={s.heading}>
        <div>
          <small className={s.eyebrow}>
            PERFORMANCE INTELLIGENCE
          </small>
          <h3>
            {showPosts
              ? "Content performance"
              : chartLabels[activeField]}
          </h3>
        </div>

        {account && (
          <select
            className={s.metricSelect}
            aria-label="Select reporting account"
            value={account.id}
            onChange={event => {
              setSelectedAccount(event.target.value);
              setHover(null);
              setMode("auto");
            }}
          >
            {eligible.map(item => (
              <option key={item.id} value={item.id}>
                {item.accountName ||
                  item.username ||
                  item.platform}
                {" · "}{item.platform}
              </option>
            ))}
          </select>
        )}
      </div>

      {field !== "followers" && (
        <div className={s.chartModes}>
          <button
            type="button"
            aria-pressed={showPosts}
            disabled={!hasPosts}
            onClick={() => {
              setMode("posts");
              setHover(null);
            }}
          >
            By post
          </button>
          <button
            type="button"
            aria-pressed={!showPosts}
            onClick={() => {
              setMode("history");
              setHover(null);
            }}
          >
            Account history
          </button>
        </div>
      )}

      {showPosts && accountId ? (
        <PostPerformanceChart
          key={accountId}
          report={report}
          accountId={accountId}
        />
      ) : (
        <>
          <div className={s.historyControls}>
            {field !== "followers" &&
              historicalMetrics.length > 0 && (
                <select
                  className={s.metricSelect}
                  aria-label="Select chart metric"
                  value={activeField}
                  onChange={event => {
                    setSelected(
                      event.target.value as ChartField
                    );
                    setHover(null);
                  }}
                >
                  {historicalMetrics.map(key => (
                    <option key={key} value={key}>
                      {chartLabels[key]}
                    </option>
                  ))}
                </select>
              )}

            {available && (
              <label>
                <input
                  type="checkbox"
                  checked={compare}
                  onChange={() => setCompare(!compare)}
                />
                Previous period
              </label>
            )}
          </div>

          {!latest ? (
            <div className={s.premiumEmpty}>
              <ImageIcon size={28}/>
              <strong>
                Account history unavailable
              </strong>
              <p>
                No recorded observations for this
                account and date range.
              </p>
              {hasPosts && field !== "followers" && (
                <button
                  type="button"
                  onClick={() => setMode("posts")}
                >
                  Explore content performance
                  <ArrowUpRight size={15}/>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className={s.chartReadout}>
                <div>
                  <small>Latest observation</small>
                  <strong>{format(latest.value)}</strong>
                  <span>{date(latest.day)}</span>
                </div>
              </div>

              <div className={s.legend}>
                <span>
                  {date(current[0].day)}
                  {" – "}
                  {date(current[count - 1].day)}
                </span>

                {available && compare && (
                  <span>
                    {date(previous[0].day)}
                    {" – "}
                    {date(previous.at(-1)!.day)}
                  </span>
                )}
              </div>

              <div className={s.plot}>
                <div className={s.axis}>
                  {[max, max / 2, 0].map((n, i) => (
                    <span key={i}>
                      {Intl.NumberFormat("en", {
                        notation: "compact",
                        maximumFractionDigits: 1
                      }).format(n)}
                    </span>
                  ))}
                </div>

                <div
                  className={s.graph}
                  onPointerMove={event => {
                    const rect = event.currentTarget
                      .getBoundingClientRect();

                    setHover(Math.max(
                      0,
                      Math.min(
                        count - 1,
                        Math.round(
                          (event.clientX - rect.left)
                          / rect.width * (count - 1)
                        )
                      )
                    ));
                  }}
                  onPointerLeave={() => setHover(null)}
                >
                  <svg
                    viewBox="0 0 600 160"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {[8, 44, 80, 116, 152].map(v => (
                      <path
                        key={v}
                        d={`M0 ${v}H600`}
                        stroke="#edf0f5"
                      />
                    ))}

                    {lines.map((line, j) => (
                      <g
                        key={j}
                        stroke={j ? "#96a6bf" : "#2262dc"}
                        fill={j ? "#96a6bf" : "#2262dc"}
                      >
                        <path
                          fill="none"
                          strokeWidth={j ? 1.6 : 2.8}
                          vectorEffect="non-scaling-stroke"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          strokeDasharray={j ? "5 5" : undefined}
                          d={line.map(({value}, i) =>
                            value == null
                              ? ""
                              : (
                                  line[i - 1]?.value != null
                                    ? "L"
                                    : "M"
                                ) + x(i) + " " + y(value)
                          ).join(" ")}
                        />

                        {line.map(({value}, i) =>
                          value != null &&
                          (
                            cursor === i ||
                            line[i + 1]?.value == null ||
                            line[i - 1]?.value == null
                          ) ? (
                            <circle
                              key={i}
                              cx={x(i)}
                              cy={y(value)}
                              r={cursor === i ? 4 : 2.5}
                            />
                          ) : null
                        )}
                      </g>
                    ))}

                    {cursor != null && (
                      <path
                        d={`M${x(cursor)} 0v160`}
                        stroke="#91a4bc"
                        strokeDasharray="3 3"
                      />
                    )}
                  </svg>

                  <input
                    type="range"
                    aria-label={chartLabels[activeField]}
                    min={0}
                    max={Math.max(0, count - 1)}
                    value={cursor ?? 0}
                    onFocus={() => setHover(0)}
                    onBlur={() => setHover(null)}
                    onChange={event =>
                      setHover(+event.target.value)
                    }
                    aria-valuetext={
                      current[cursor ?? 0]?.day +
                      " " +
                      (
                        current[cursor ?? 0]?.value
                        ?? "Unavailable"
                      )
                    }
                  />

                  {cursor != null && (
                    <div
                      role="tooltip"
                      className={s.tip}
                      style={{
                        left: x(cursor) / 6 + "%",
                        transform: cursor >= count / 2
                          ? "translateX(-100%)"
                          : undefined
                      }}
                    >
                      {lines.map((line, j) => {
                        const item = line[cursor];

                        return item ? (
                          <div key={j}>
                            {date(item.day)}
                            <strong>
                              {format(item.value)}
                            </strong>
                          </div>
                        ) : null;
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className={s.ticks}>
                {current.filter((_, i) =>
                  i === 0 ||
                  i === count - 1 ||
                  (
                    count > 5 &&
                    i % Math.ceil(count / 4) === 0 &&
                    i < count - 2
                  )
                ).map(item => (
                  <span key={item.day}>
                    {date(item.day)}
                  </span>
                ))}
              </div>

              <div className={s.chartCoverage}>
                <small>
                  {observedDays} of {count}
                  {" "}days with observations
                </small>
                <small>Single-account history</small>
                <small>
                  Missing observations are not zero.
                </small>
                {(activeField === "views" ||
                  activeField === "engagement") && (
                    <small>
                      Reporting windows depend on the platform.
                    </small>
                  )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

export function AudienceSummary({report}:{report:Report}) {
  const metric = report.performance.followers;
  const connected = accounts(report);

  const measured = connected.filter(account =>
    account.accountMetricSnapshots.some(
      snapshot => snapshot.followers != null
    )
  ).length;

  const advanced = Boolean(report.advancedAccess);
  const delta = advanced ? metric?.delta : null;
  const percent = advanced ? metric?.percent : null;

  const signed = (value:number|null|undefined) =>
    value == null
      ? "—"
      : `${value > 0 ? "+" : ""}${format(value)}`;

  const growth = percent == null
    ? "—"
    : `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`;

  return (
    <section
      className={s.audienceSummary}
      aria-label="Audience performance summary"
    >
      <div className={s.audienceCards}>
        <article className={s.audienceCard}>
          <span>Recorded followers</span>
          <strong>{format(metric?.value)}</strong>
          <small>Latest available account counts</small>
        </article>

        <article className={s.audienceCard}>
          <span>Net follower growth</span>
          <strong
            data-positive={delta != null && delta > 0}
            data-negative={delta != null && delta < 0}
          >
            {signed(delta)}
          </strong>
          <small>
            {advanced
              ? "Between comparable observations"
              : "Available on Studio"}
          </small>
        </article>

        <article className={s.audienceCard}>
          <span>Growth rate</span>
          <strong
            data-positive={percent != null && percent > 0}
            data-negative={percent != null && percent < 0}
          >
            {growth}
          </strong>
          <small>
            {advanced
              ? "Relative to recorded baseline"
              : "Available on Studio"}
          </small>
        </article>

        <article className={s.audienceCard}>
          <span>Reporting coverage</span>
          <strong>{measured} / {connected.length}</strong>
          <small>Accounts with follower observations</small>
        </article>
      </div>

      <div className={s.audienceContext}>
        <strong>Understanding your audience data</strong>
        <p>
          {metric?.basis || "Follower history unavailable."}
          {metric?.note ? ` · ${metric.note}` : ""}
        </p>
        <p>
          Follower counts are recorded observations, not
          unique people across platforms. Missing data is
          never treated as zero.
        </p>
      </div>
    </section>
  );
}


export function ChannelList({
  report,
  field = "reach"
}: {
  report: Report;
  field?: Field;
}) {
  const list = accounts(report);

  return (
    <section className={`${s.box} ${s.channelCard}`}>
      <div className={s.heading}>
        <div>
          <small className={s.eyebrow}>
            CONNECTED ACCOUNTS
          </small>
          <h3>Channel performance</h3>
        </div>
        <span className={s.channelCount}>
          {list.length}
        </span>
      </div>

      {list.length === 0 && (
        <p className={s.empty}>
          No connected accounts in this view.
        </p>
      )}

      <div className={s.channelList}>
        {list.map(account => {
          const posts = report.accountPosts.filter(
            post => post.connectionId === account.id
          );

          const snapshot = account.accountMetricSnapshots
            .find(item => item[field] != null);

          const followers = account.accountMetricSnapshots
            .find(item => item.followers != null);

          const views = posts.filter(
            post => post.views != null
          );

          const engagements = posts.filter(
            post => post.engagement != null
          );

          const value = snapshot
            ? snapshot[field]
            : field === "followers"
              ? null
              : views.length
                ? views.reduce(
                    (sum, post) => sum + (post.views ?? 0),
                    0
                  )
                : engagements.length
                  ? engagements.reduce(
                      (sum, post) =>
                        sum + (post.engagement ?? 0),
                      0
                    )
                  : followers?.followers ?? null;

          const basis = snapshot
            ? field === "reach"
              ? "Latest daily reach"
              : "Latest followers"
            : field === "followers"
              ? "Followers unavailable"
              : views.length
                ? "Lifetime views · selected posts"
                : engagements.length
                  ? "Lifetime engagements · selected posts"
                  : followers
                    ? "Latest followers"
                    : "Data unavailable";

          return (
            <details
              key={account.id}
              className={s.channelItem}
            >
              <summary>
                <span className={s.channelIcon}>
                  <PlatformBrandIcon
                    platform={account.platform}
                    size={23}
                  />
                </span>

                <span className={s.channelIdentity}>
                  <b>
                    {account.accountName ||
                      account.username ||
                      account.platform}
                  </b>
                  <small>{basis}</small>
                </span>

                <strong>{format(value)}</strong>
                <ChevronDown size={14}/>
              </summary>

              <div className={s.channelDetails}>
                <span>
                  Followers
                  <b>{format(followers?.followers)}</b>
                </span>
                <span>
                  Posts in period
                  <b>{posts.length}</b>
                </span>
                <span>
                  Posts with view statistics
                  <b>{views.length}</b>
                </span>
                <span>
                  Last successful sync
                  <b>
                    {account.lastSyncAt
                      ? date(account.lastSyncAt)
                      : "Unavailable"}
                  </b>
                </span>
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}

export function Thumbnail({
  report,
  post
}: {
  report: Report;
  post: Post;
}) {
  const [failedUrls, setFailedUrls] =
    useState<string[]>([]);

  const linked = report.posts.find(p =>
    p.platform === post.platform &&
    (
      (
        p.platformPostId === post.platformPostId &&
        p.connection?.id === post.connectionId
      ) ||
      (
        post.permalink &&
        p.permalink === post.permalink
      )
    )
  );

  const asset = linked?.calendarPost.assets.find(
    a => a.previewUrl &&
      /image|photo/i.test(a.mediaType)
  );

  const nativeUrl = (() => {
    try {
      const parsed = new URL(post.thumbnailUrl || "");
      return parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password
        ? parsed.href
        : null;
    } catch {
      return null;
    }
  })();

  const candidates = [
    asset?.previewUrl,
    nativeUrl
  ];

  const url = candidates.find(
    candidate =>
      candidate &&
      !failedUrls.includes(candidate)
  );

  return (
    <span className={s.thumb}>
      {url ? (
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() =>
            setFailedUrls(previous =>
              previous.includes(url)
                ? previous
                : [...previous, url]
            )
          }
        />
      ) : (
        <ImageIcon size={16}/>
      )}

      <i>
        <PlatformBrandIcon
          platform={post.platform}
          size={15}
        />
      </i>
    </span>
  );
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
export function ExportButton({
  report,
  scope,
  calendarId,
  client = false
}: {
  report: Report;
  scope: string;
  calendarId?: string;
  client?: boolean;
}) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  function downloadCsv() {
    const a = document.createElement("a");

    a.href = URL.createObjectURL(
      new Blob(
        ["\uFEFF", exportRows(report, scope)],
        { type: "text/csv;charset=utf-8" }
      )
    );

    a.download =
      "Showwork-" +
      report.period.start.slice(0, 10) +
      "-" +
      report.period.end.slice(0, 10) +
      ".csv";

    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function downloadPdf() {
    if (
      exporting ||
      !calendarId ||
      client ||
      !report.advancedAccess
    ) return;

    setExporting(true);
    setError("");

    try {
      const query = new URLSearchParams({
        from: report.period.start.slice(0, 10),
        to: report.period.end.slice(0, 10)
      });

      if (scope) query.set("platform", scope);

      const response = await fetch(
        `/api/calendars/${encodeURIComponent(calendarId)}/reporting/export?${query}`,
        { cache: "no-store" }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(
          data?.error || "Could not generate the PDF report."
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");

      a.href = url;
      a.download =
        "Showwork-Performance-" +
        report.period.start.slice(0, 10) +
        "-" +
        report.period.end.slice(0, 10) +
        ".pdf";

      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not download report."
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <details className={s.exportMenu}>
      <summary className={s.export}>
        <Download size={15}/>
        {exporting ? "Generating..." : "Export"}
        <ChevronDown size={13}/>
      </summary>

      <div className={s.exportOptions}>
        <strong>Download report</strong>

        {!client && calendarId && (
          <button
            type="button"
            disabled={exporting || !report.advancedAccess}
            onClick={() => void downloadPdf()}
          >
            <FileText size={19}/>
            <span>
              <b>PDF report</b>
              <small>
                {report.advancedAccess
                  ? "Client-ready performance report"
                  : "Requires advanced analytics"}
              </small>
            </span>
          </button>
        )}

        <button type="button" onClick={downloadCsv}>
          <FileSpreadsheet size={19}/>
          <span>
            <b>CSV spreadsheet</b>
            <small>Detailed performance data</small>
          </span>
        </button>

        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
