"use client";
import { useId, useState, useEffect } from "react";
import {
  industries,
  countries,
  cities,
  blank,
  type Profile,
} from "@/lib/intelligence/profile";
export type Business = Profile & {
  name: string;
  id: string;
  participating: boolean;
};
function Search({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: Record<string, string>;
  value: string;
  change: (v: string) => void;
}) {
  const id = useId(),
    [term, set] = useState("");
  useEffect(() => {
    if (value) set(options[value]);
  }, [value, options]);
  return (
    <label>
      {label}
      <input
        required
        list={id}
        value={term}
        onChange={(e) => {
          const text = e.target.value;
          set(text);
          change(
            Object.keys(options).find(
              (k) => options[k].toLowerCase() === text.trim().toLowerCase(),
            ) || "",
          );
        }}
        placeholder={"Search " + label.toLowerCase()}
      />
      <datalist id={id}>
        {Object.values(options)
          .sort()
          .map((v) => (
            <option key={v} value={v} />
          ))}
      </datalist>
    </label>
  );
}
export default function Classification({
  value: v,
  change,
  name,
  rename,
  locked = false,
}: {
  value: Profile;
  change: (v: Profile) => void;
  name: string;
  rename: (s: string) => void;
  locked?: boolean;
}) {
  const id = useId(),
    [list, set] = useState<Business[]>([]);
  useEffect(() => {
    if (!locked)
      fetch("/api/intelligence/business", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .then(set)
        .catch(() => {});
  }, [locked]);
  const [directory, fill] = useState<Record<string, string[]>>({});
  useEffect(() => {
    if (v.country)
      fetch("/showwork-cities.json")
        .then((r) => r.json())
        .then(fill)
        .catch(() => {});
  }, [v.country]);
  const suggestions = Array.from(
    new Set([...(cities[v.country] || []), ...(directory[v.country] || [])]),
  )
    .filter((c) => c.toLowerCase().includes(v.city.trim().toLowerCase()))
    .slice(0, 90);
  const matches = list.filter(
    (b) => b.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
  return (
    <div className="grid gap-3 py-3 text-sm font-medium text-slate-700 [&_input]:mt-1 [&_input]:block [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:bg-white [&_input]:p-3">
      {matches.map((b) => (
        <button
          type="button"
          key={b.id}
          className="rounded-lg bg-blue-50 p-2 text-blue-800"
          onClick={() => {
            rename(b.name);
            change({
              businessId: b.id,
              industry: b.industry,
              country: b.country,
              city: b.city,
            });
          }}
        >
          Reuse {b.name} · {industries[b.industry]} · {b.city}, {b.country}
        </button>
      ))}
      {v.businessId && !locked ? (
        <button type="button" onClick={() => change(blank)}>
          Linked to {industries[v.industry]} · {v.city}, {v.country} · Use a new
          business instead
        </button>
      ) : (
        <>
          <Search
            value={v.industry}
            label="Industry"
            options={industries}
            change={(industry) => change({ ...v, industry })}
          />
          <Search
            value={v.country}
            label="Country"
            options={countries}
            change={(country) => change({ ...v, country, city: "" })}
          />
          <label>
            City
            <input
              required
              maxLength={80}
              placeholder="Search or type a city"
              list={id}
              value={v.city}
              onChange={(e) => change({ ...v, city: e.target.value })}
            />
          </label>
          <datalist id={id}>
            {suggestions.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </datalist>
          <small>
            City suggestions adapted from{" "}
            <a
              href="https://www.geonames.org/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              GeoNames
            </a>{" "}
            (CC BY). You can also type your city.
          </small>
        </>
      )}
    </div>
  );
}
