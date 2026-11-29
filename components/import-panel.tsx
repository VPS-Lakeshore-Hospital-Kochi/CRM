"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, FileUp } from "lucide-react";
import { checkImport, runImport, type ImportOutcome } from "@/actions/import";
import { Button, buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

type Kind = "doctors" | "accounts";
type Column = { header: string; required?: boolean; note: string };

const LABEL: Record<Kind, string> = { doctors: "Referring doctors", accounts: "Accounts" };

/**
 * Import in two steps: check the file, then import what passed. The check shows every row that
 * would be skipped or refused, with its line number and the reason, before anything is written.
 */
export function ImportPanel({ columns }: { columns: Record<Kind, Column[]> }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("doctors");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportOutcome | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = (next?: Kind) => {
    if (next) setKind(next);
    setText("");
    setFileName(null);
    setResult(null);
    if (fileInput.current) fileInput.current.value = "";
  };
  const check = () => startTransition(async () => setResult(await checkImport(kind, text)));
  const run = () =>
    startTransition(async () => {
      const outcome = await runImport(kind, text);
      setResult(outcome);
      if (outcome.imported) router.refresh();
    });
  const done = result?.imported != null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex rounded-full border border-line-strong p-0.5 sm:w-fit" role="group" aria-label="What the file holds">
          {(Object.keys(LABEL) as Kind[]).map((k) => (
            <button key={k} type="button" onClick={() => reset(k)} aria-pressed={kind === k} className={cn("h-9 flex-1 rounded-full px-4 text-[13px] sm:flex-none", kind === k ? "bg-navy font-semibold text-white" : "text-ink-2")}>
              {LABEL[k]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            id="import-file"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setFileName(file.name);
              setResult(null);
              setText(await file.text());
            }}
          />
          <label htmlFor="import-file" className={buttonClass("outline", "md", "cursor-pointer")}>
            <FileUp size={16} aria-hidden /> Choose a CSV file
          </label>
          <a href={`/api/export/template-${kind}`} className={buttonClass("ghost", "md")}>
            <Download size={16} aria-hidden /> Blank template
          </a>
          {fileName && <span className="text-[13px] text-ink-2">{fileName}</span>}
        </div>

        <div>
          <label htmlFor="import-text" className="mb-1 block text-xs font-semibold text-ink-2">
            Or paste the rows, header first
          </label>
          <textarea
            id="import-text"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setResult(null);
            }}
            rows={7}
            spellCheck={false}
            placeholder={columns[kind].map((c) => c.header).join(",")}
            className="num block w-full rounded-xl border border-line-strong bg-card px-3 py-2 text-[13px] focus:border-blue"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant={result?.ok && !done ? "outline" : "primary"} disabled={pending || !text.trim()} onClick={check}>
            {pending && !result ? "Checking…" : "Check the file"}
          </Button>
          {result?.ok && !done && result.ready > 0 && (
            <Button variant="primary" disabled={pending} onClick={run}>
              {pending ? "Importing…" : `Import ${result.ready} ${result.ready === 1 ? "row" : "rows"}`}
            </Button>
          )}
          {(text || result) && (
            <Button variant="ghost" disabled={pending} onClick={() => reset()}>
              Start again
            </Button>
          )}
        </div>

        {result && (
          <div aria-live="polite" className="space-y-3">
            {result.error && <p className="rounded-xl bg-crit-bg px-3.5 py-2.5 text-[13px] font-semibold text-crit">{result.error}</p>}
            {done && (
              <p className="flex items-center gap-2 rounded-xl bg-good-bg px-3.5 py-2.5 text-[13px] font-semibold text-good">
                <CheckCircle2 size={16} aria-hidden /> Imported {result.imported} {result.imported === 1 ? "row" : "rows"}.
              </p>
            )}
            {result.ok && (
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["In the file", result.total, "text-navy"],
                  [done ? "Imported" : "Ready to import", done ? result.imported : result.ready, "text-good"],
                  ["Already in the CRM", result.skipped.length, "text-ink-2"],
                  ["With problems", result.errors.length, result.errors.length ? "text-crit" : "text-ink-2"],
                ].map(([label, value, tone]) => (
                  <div key={label as string} className="rounded-xl border border-line p-3">
                    <dt className="text-xs text-ink-3">{label}</dt>
                    <dd className={cn("num text-2xl font-light", tone as string)}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <Lines title="Rows with problems — not imported" tone="text-crit" lines={result.errors.map((e) => [e.line, e.message])} />
            <Lines title="Skipped — already there" tone="text-ink-2" lines={result.skipped.map((s) => [s.line, s.reason])} />
            <Lines title="Worth knowing" tone="text-warn" lines={result.warnings.map((w) => [w.line, w.message])} />
          </div>
        )}
      </div>

      <aside className="border-t border-line bg-shell/40 p-4 sm:p-5 lg:border-l lg:border-t-0">
        <h3 className="text-sm font-semibold text-ink">Columns for {LABEL[kind].toLowerCase()}</h3>
        <p className="mt-1 text-xs text-ink-3">The first row names the columns, in any order. Columns not listed here are ignored. Save a spreadsheet as CSV to import it.</p>
        <dl className="mt-3 space-y-2">
          {columns[kind].map((c) => (
            <div key={c.header} className="text-[13px]">
              <dt className="font-semibold text-ink">
                {c.header}
                {c.required && <span className="text-crimson"> *</span>}
              </dt>
              {c.note && <dd className="text-xs text-ink-3">{c.note}</dd>}
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
}

function Lines({ title, tone, lines }: { title: string; tone: string; lines: [number, string][] }) {
  if (lines.length === 0) return null;
  return (
    <details className="rounded-xl border border-line" open={lines.length <= 8}>
      <summary className={cn("px-3.5 py-2.5 text-[13px] font-semibold", tone)}>
        {title} ({lines.length})
      </summary>
      <ul className="max-h-64 space-y-1 overflow-y-auto border-t border-line px-3.5 py-2.5 text-[13px] text-ink-2">
        {lines.map(([line, message], i) => (
          <li key={i}>
            <span className="num mr-2 text-ink-3">Line {line}</span>
            {message}
          </li>
        ))}
      </ul>
    </details>
  );
}
