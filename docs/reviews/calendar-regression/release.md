# Marketing Workspace | Controlled release review

Local release candidate for staging. No deployment or migration performed.

## Results

The baseline supplied a Friday date and appreciation objective without dated holiday evidence. Instructions called for omission when unsupported. The exact model decision is unknown. The revision passes the [Nigerian announcement](https://radionigeria.frcn.gov.ng/news/fg-announces-public-holidays-for-christmas-new-year-celebrations) with the matching dates for this period and asks for an audience relevance check. Other local occasions still depend on verified research or documented business events. A holiday does not establish opening hours.

The same synthetic workspace produced seven drafts and zero review warnings. Christmas was acknowledged. The demo post addressed context lost in handovers, naming supported connected channels and suggested replies. The fixture does not document every real Showwork capability. Conversion lift was not measured.

The first visual run repeated a photo comparison and a regenerated caption repeated an access caveat. After a targeted prompt correction the two visual retests used different scenes, media and storytelling devices. The caption retest retained access conditions inline. The PDF pairs the original calendar with execution outputs, using visual retests on days 1 and 4. The separate caption retest did not replace calendar copy. Only affected tools were rerun live after the final wording change. All regression suites were rerun.

## One isolated run with gpt-6.1-sol

| Output | Calls | Input incl. cache | Cache reads | Cache writes | Output | USD estimate | Seconds |
|---|---:|---:|---:|---:|---:|---:|---:|
| Seven drafts through review | 6 | 32513 | 7482 | 25013 | 7580 | 0.13912 | 148.798 |
| Seven separate execution requests | 7 | 25215 | 10552 | 14642 | 3072 | 0.06842 | 96.845 |
| Caption, hashtags, production notes | 3 | 11726 | 4186 | 7531 | 449 | 0.02375 | 20.131 |
| Two visual retests and caption retest | 3 | 12029 | 2301 | 9719 | 1642 | 0.04097 | 50.161 |

[Standard model pricing](https://developers.openai.com/api/docs/models/gpt-6.1-sol) per million tokens uses $2 ordinary input, $0.10 cache reads, $2.50 writes and $10 output. Subtract reads and writes from input before pricing ordinary input. Counts come from API usage. Estimated total $0.27226 excluding infrastructure. Calendar time includes parallel writing. Tool times sum sequential requests. Excludes queue delay, persistence and user interaction. This is one observation, not a latency guarantee or invoice.

## Verification and scope

227 application tests and 23 worker tests passed. Application and worker TypeScript checks passed. Tests cover historical drafts, scoped edits, preservation of saved copy, trial restrictions, plan changes, concurrent allowance use, job recovery and refunds. Real executions used simulated storage with synthetic inputs and no billing mutations. The runner exercised all six execution kinds. No production customer workspace was opened.

Marketing trial allowance is 10 AI credits, at most three drafts per generation. A seven-day batch needs paid access. Creator, Growth, Studio and Agency have 100, 250, 500 and 2,000 generation units per cycle respectively. A paid calendar consumes one unit. Each separate regeneration increments both generation and regeneration use. Internal model calls are not separate plan charges. Check both counters on the target integration in staging.

## Rollout after approval

1. Prepare a clean Marketing-only release against the intended base. Include the shared context, editorial, research and creative quality dependencies, individual tool routes and background generation paths. Review shared lib/openai.ts hunks separately. Exclude unrelated Engage changes, migrations and test outputs. This checkout contains mixed work. Do not release it wholesale.
2. Build web and VPS worker from the same revision in staging. Run the application and worker type checks, regression suites and worker build. Confirm the configured model and content brief generation path. No new environment variable or schema change is required by this patch.
3. Use an isolated staging queue and synthetic paid workspace. Check enqueue, claim, completion, review, persistence, reopen, single-field edits and quota counters. Check a trial rejects seven drafts. Inspect a legacy draft without rewriting it. Confirm worker lease and timeout accommodate multi-minute jobs. Keep publishing disconnected.
4. After sign-off, use a restricted pilot environment with matching web and worker versions. Monitor failed jobs, retries, duplicated charges, generation time, token costs and sampled copy. Expand only after checking factual claims and prior workspace behaviour.
5. For regressions, pause new job intake, let in-flight jobs settle and restore both previous artifacts. Reconcile job IDs and usage before retrying. Preserve saved drafts.
