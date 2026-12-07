"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { FiSearch, FiAlertCircle, FiCheckCircle, FiXCircle } from "react-icons/fi";

interface SeoCheck {
  id: string;
  label: string;
  passed: boolean;
  value?: string;
  tip?: string;
  impact: "high" | "medium" | "low";
  points: number;
  maxPoints: number;
}

interface SeoResult {
  url: string;
  finalUrl: string;
  status: number;
  seo: {
    score: number;
    grade: string;
    checks: SeoCheck[];
    quickWins: SeoCheck[];
  };
}

interface ErrorResponse {
  error?: string;
}

function barClass(score: number): string {
  if (score >= 75) return "bg-green-500";
  if (score >= 55) return "bg-yellow-500";
  return "bg-red-500";
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border/20 bg-white/[0.02] p-4">
      <h2 className="mb-3 text-sm font-semibold text-primary">{title}</h2>
      {children}
    </div>
  );
}

function CheckRow({ check }: { check: SeoCheck }) {
  return (
    <li className="flex items-start justify-between gap-3 border-b border-border/15 py-3 last:border-0">
      <div className="flex min-w-0 items-start gap-2">
        {check.passed ? (
          <FiCheckCircle className="mt-0.5 shrink-0 text-green-400" aria-label="Passed" />
        ) : (
          <FiXCircle className="mt-0.5 shrink-0 text-red-400" aria-label="Failed" />
        )}
        <div className="min-w-0">
          <p className="font-semibold text-white">{check.label}</p>
          {check.tip && <p className="text-xs text-text-muted">{check.tip}</p>}
        </div>
      </div>
      <div className="min-w-0 text-right">
        <p className="break-all font-mono text-xs text-text">{check.value ?? "—"}</p>
        <p className="text-xs text-text-muted/60">
          {check.points}/{check.maxPoints} pts
        </p>
      </div>
    </li>
  );
}

export default function SeoAnalyzer() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SeoResult | null>(null);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = input.trim();
    // Without a scheme, assume https. Any other scheme is sent as typed and refused by the API.
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      new URL(candidate);
    } catch {
      setData(null);
      setError("Enter a valid URL, for example https://example.com.");
      return;
    }

    const params = new URLSearchParams({ url: candidate });

    setLoading(true);
    setError("");
    setData(null);
    try {
      const res = await fetch(`/api/seo?${params.toString()}`, {
        // The API waits up to 10 s for the page and 5 s for each of robots.txt and sitemap.xml.
        signal: AbortSignal.timeout(60_000),
      });
      const body = (await res.json()) as SeoResult & ErrorResponse;
      if (!res.ok) {
        setError(body.error ?? "The analysis could not be completed.");
      } else {
        setData(body);
      }
    } catch {
      setError("The analysis could not be completed. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="url" className="sr-only">URL</label>
        <input
          id="url"
          type="text"
          inputMode="url"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://example.com"
          autoComplete="off"
          spellCheck={false}
          maxLength={2000}
          className="flex-1 rounded-xl border border-border/40 bg-surface px-4 py-3 text-text placeholder:text-text-muted/50 focus:border-primary focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FiSearch aria-hidden="true" />
          {loading ? "Analyzing…" : "Analyze"}
        </button>
      </form>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <section aria-label="SEO results" className="space-y-4">
          <Section title="Score">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <p className="text-3xl font-bold text-white">
                {data.seo.score}
                <span className="text-base font-normal text-text-muted">/100</span>
              </p>
              <p className="text-lg font-semibold text-white">Grade {data.seo.grade}</p>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={data.seo.score}>
              <div className={`h-full rounded-full transition-all duration-500 ${barClass(data.seo.score)}`} style={{ width: `${data.seo.score}%` }} />
            </div>
            <p className="mt-3 break-all text-xs text-text-muted">
              Analyzed: {data.finalUrl} (HTTP {data.status})
            </p>
          </Section>

          {data.seo.quickWins.length > 0 && (
            <Section title="Quick wins">
              <ol className="list-decimal space-y-2 pl-5 text-sm text-text-muted">
                {data.seo.quickWins.map((win) => (
                  <li key={win.id}>
                    <span className="font-semibold text-white">{win.label}.</span>{" "}
                    {win.tip ?? ""}
                  </li>
                ))}
              </ol>
            </Section>
          )}

          <Section title="Checks">
            <ul>
              {data.seo.checks.map((check) => (
                <CheckRow key={check.id} check={check} />
              ))}
            </ul>
          </Section>
        </section>
      )}
    </div>
  );
}
