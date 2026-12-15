import { ArrowDown, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, X, Check, Eye, Heart, MessageCircle, PartyPopper, Play, Sparkles, ThumbsUp, TriangleAlert, Hand } from "lucide-react";

const interfaceSymbols = new Map([
  ["\u2190", ArrowLeft], ["\u2191", ArrowUp], ["\u2192", ArrowRight], ["\u2193", ArrowDown],
  ["\u2197", ArrowUpRight], ["\u2198", ArrowDownRight], ["\u2794", ArrowRight],
  ["\u279c", ArrowRight], ["\u2304", ChevronDown],
  ["\u2039", ChevronLeft], ["\u203a", ChevronRight], ["\u2713", Check], ["\u2715", X],
]);

/** Render caption emoji and decorative symbols as SVGs while preserving their source text. */
export default function IconText({ text }: { text: string }) {
  const parts = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)];
  return <>{parts.map(({ segment, index }) => {
    const symbol = interfaceSymbols.get(segment.replace(/[\uFE0E\uFE0F]/gu, ""));
    if (!symbol && !/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u.test(segment)) return segment;
    const Icon = symbol ?? (/[👀👁]/u.test(segment) ? Eye
      : /[🎉🎊🥳]/u.test(segment) ? PartyPopper
      : /[❤♥💙💚💛💜🖤🤍💗💖💕]/u.test(segment) ? Heart
      : /[👍]/u.test(segment) ? ThumbsUp
      : /[✅✔☑]/u.test(segment) ? Check
      : /[⚠🚨]/u.test(segment) ? TriangleAlert
      : /[▶⏯]/u.test(segment) ? Play
      : /[👋🤝🙌]/u.test(segment) ? Hand
      : /[💬🗨]/u.test(segment) ? MessageCircle : Sparkles);
    return <Icon key={index} aria-label="Caption symbol" role="img" style={{ display: "inline-block", width: "1em", height: "1em", verticalAlign: "-.12em", marginInline: ".1em" }} strokeWidth={1.7} />;
  })}</>;
}
