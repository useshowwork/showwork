"use client";
import { useState } from "react";
import {
  type Question,
  options,
  visible,
  readAnswers,
} from "@/lib/intelligence/pulse";
export default function Questions({ questions }: { questions: Question[] }) {
  const [answers, set] = useState<unknown[]>([]);
  return (
    <div
      onChange={(e) =>
        set(
          readAnswers(
            questions,
            new FormData(e.currentTarget.closest("form")!),
          ),
        )
      }
    >
      {questions.map(
        (q, i) =>
          visible(q, answers) && (
            <fieldset key={i} className="my-5 space-y-2">
              <legend className="mb-2 font-semibold">
                {q.title}{" "}
                {q.required === false ||
                (q.type === "Optional text" && !q.required)
                  ? "(optional)"
                  : "*"}
              </legend>
              {q.type === "Optional text" ? (
                <textarea
                  className="w-full rounded-lg border p-3"
                  name={String(i)}
                  required={q.required}
                  maxLength={500}
                  placeholder="Do not include private or identifying information"
                />
              ) : (
                options(q).map((o) => (
                  <label
                    key={o}
                    className="flex items-center gap-3 rounded-lg border p-3"
                  >
                    <input
                      style={{ width: "auto" }}
                      name={String(i)}
                      type={q.type === "Multiple choice" ? "checkbox" : "radio"}
                      required={
                        q.required !== false && q.type !== "Multiple choice"
                      }
                      value={o}
                    />
                    {o}
                  </label>
                ))
              )}
            </fieldset>
          ),
      )}
    </div>
  );
}
