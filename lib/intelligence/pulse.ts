import { cityKey, countries, industries } from "./profile";
export const kinds = [
  "Single choice",
  "Multiple choice",
  "Numeric ranges",
  "Rating",
  "Yes or no",
  "Optional text",
] as const;
export type Question = {
  title: string;
  type: (typeof kinds)[number];
  options: string[];
  required?: boolean;
  when?: { index: number; choice: string };
};
export type Target = {
  industry: string;
  country: string;
  city: string;
  audience?: "business" | "public";
  topic?: string;
  limit?: number;
  repeat?: number;
};
export type Survey = {
  id: string;
  title: string;
  questions: Question[];
  target: Target;
  starts: string;
  ends: string;
  published: boolean;
};
export function validSurvey(s: Survey) {
  const t = s.target;
  return (
    typeof s.title === "string" &&
    !!s.title.trim() &&
    s.title.length <= 150 &&
    t &&
    (!t.audience || ["business", "public"].includes(t.audience)) &&
    (!t.topic || topics.includes(t.topic)) &&
    (t.limit === undefined ||
      (Number.isInteger(t.limit) && t.limit >= 1 && t.limit <= 100000)) &&
    (t.repeat === undefined ||
      ([0, 7, 30, 90].includes(t.repeat) &&
        (!t.repeat ||
          Date.parse(s.ends) - Date.parse(s.starts) < t.repeat * 86400000))) &&
    [t.country, t.industry, t.city].every((v) => typeof v === "string") &&
    (!t.industry || Object.hasOwn(industries, t.industry)) &&
    (!t.country || Object.hasOwn(countries, t.country)) &&
    (!t.city || !!cityKey(t.city)) &&
    [s.starts, s.ends].every(
      (d) =>
        /^\d{4}-\d\d-\d\d$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().startsWith(d),
    ) &&
    s.starts <= s.ends &&
    Array.isArray(s.questions) &&
    s.questions.length > 0 &&
    s.questions.length <= 20 &&
    s.questions.every(
      (q, i) =>
        q &&
        kinds.includes(q.type) &&
        (q.required === undefined || typeof q.required === "boolean") &&
        (q.when === undefined ||
          (q.when &&
            Number.isInteger(q.when.index) &&
            q.when.index >= 0 &&
            q.when.index < i &&
            options(s.questions[q.when.index]).includes(q.when.choice))) &&
        typeof q.title === "string" &&
        q.title.trim() &&
        q.title.length <= 200 &&
        Array.isArray(q.options) &&
        q.options.length <= 20 &&
        (kinds.indexOf(q.type) >= 3 || q.options.length >= 2) &&
        new Set(q.options).size === q.options.length &&
        q.options.every(
          (v) => typeof v === "string" && v.trim() && v.length <= 80,
        ),
    )
  );
}
export function options(q: Question) {
  return q.type === "Rating"
    ? ["1", "2", "3", "4", "5"]
    : q.type === "Yes or no"
      ? ["Yes", "No"]
      : q.type === "Optional text"
        ? []
        : q.options;
}
export function validAnswers(questions: Question[], a: unknown) {
  if (!Array.isArray(a) || questions.length !== a.length) return false;
  return questions.every((q, i) => {
    const v = a[i],
      text = q.type === "Optional text";
    if (text ? typeof v !== "string" : !Array.isArray(v)) return false;
    if (!visible(q, a)) return !v.length;
    if (!v.length) return q.required === false || (text && q.required !== true);
    if (text) return v.length <= 500 && !!v.trim();
    return (
      (q.type === "Multiple choice" || v.length === 1) &&
      new Set(v).size === v.length &&
      v.every((x: string) => options(q).includes(x))
    );
  });
}
export const purposes = {
  workflow: "Operational research",
  benchmark: "Industry benchmarking",
  pulse: "Business Pulse research",
  social: "Eligible social media research",
  consumer: "Consumer research",
  commercial: "Commercial research",
};
export const topics = [
  "Market research",
  "Customer satisfaction",
  "Product feedback",
  "Purchasing preferences",
  "Price sensitivity",
  "Brand perception",
  "Business confidence",
  "Technology adoption",
  "Industry research",
  "Product interest",
  "Purchase intention",
  "Purchasing barriers",
  "Enquiry",
  "Business-reported demand",
];
export function visible(q: Question, a: unknown[]) {
  if (!q.when) return true;
  const prev = a[q.when.index];
  return Array.isArray(prev) && prev.includes(q.when.choice);
}
export function readAnswers(questions: Question[], form: FormData) {
  const answers: (string | string[])[] = [];
  questions.forEach((q, i) =>
    answers.push(
      !visible(q, answers)
        ? q.type === "Optional text"
          ? ""
          : []
        : q.type === "Optional text"
          ? String(form.get(String(i)) || "").trim()
          : form.getAll(String(i)).map(String),
    ),
  );
  return answers;
}
