"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Phone, Plus, X, MapPin, RefreshCw, Ban, UserPlus, ListTodo, KeyRound } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import type { ActionState, FormAction } from "@/lib/action-state";

export type FieldDef = {
  name: string;
  label: string;
  type?: "text" | "tel" | "email" | "number" | "money" | "date" | "datetime" | "select" | "textarea" | "checkbox" | "password";
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  hint?: string;
  /** Take the full width of the form on wide screens. */
  wide?: boolean;
  /** Show this field only while another field holds one of these values. */
  showWhen?: { field: string; in: string[] };
};

export type FormValues = Record<string, string | number | boolean | null | undefined>;

const ICONS = {
  plus: Plus,
  pencil: Pencil,
  phone: Phone,
  pin: MapPin,
  check: Check,
  renew: RefreshCw,
  ban: Ban,
  user: UserPlus,
  task: ListTodo,
  key: KeyRound,
};

const inputClass =
  "block w-full rounded-xl border border-line-strong bg-card px-3 text-sm text-ink placeholder:text-ink-3/70 focus:border-blue focus:outline-2 focus:outline-offset-0 focus:outline-blue/30";

/**
 * A button that opens a form in a dialog. The form is described by `fields` and saved by a
 * server action; on success the dialog closes and the page shows the fresh data.
 */
export function FormDialog({
  title,
  description,
  triggerLabel,
  triggerVariant = "outline",
  triggerSize = "sm",
  triggerIcon,
  triggerClassName,
  action,
  fields,
  values = {},
  hidden = {},
  submitLabel = "Save",
}: {
  title: string;
  description?: string;
  triggerLabel: string;
  triggerVariant?: ButtonVariant;
  triggerSize?: ButtonSize;
  triggerIcon?: keyof typeof ICONS;
  triggerClassName?: string;
  action: FormAction;
  fields: FieldDef[];
  values?: FormValues;
  hidden?: Record<string, string>;
  submitLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const Icon = triggerIcon ? ICONS[triggerIcon] : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <Button variant={triggerVariant} size={triggerSize} className={triggerClassName} onClick={() => setOpen(true)}>
        {Icon && <Icon size={triggerSize === "sm" ? 14 : 16} aria-hidden />}
        {triggerLabel}
      </Button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        className="m-auto max-h-[calc(100dvh-24px)] w-[min(680px,calc(100vw-24px))] overflow-hidden rounded-2xl bg-card p-0 text-ink shadow-pop"
      >
        {open && (
          <FormBody
            title={title}
            description={description}
            action={action}
            fields={fields}
            values={values}
            hidden={hidden}
            submitLabel={submitLabel}
            onClose={() => setOpen(false)}
          />
        )}
      </dialog>
    </>
  );
}

/** Mounted afresh each time the dialog opens, so a previous submit's state never lingers. */
function FormBody({
  title,
  description,
  action,
  fields,
  values,
  hidden,
  submitLabel,
  onClose,
}: {
  title: string;
  description?: string;
  action: FormAction;
  fields: FieldDef[];
  values: FormValues;
  hidden: Record<string, string>;
  submitLabel: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const uid = useId();
  const [revealed, setRevealed] = useState<string | null>(null);

  // The outcome is handled here, in the action, rather than in an effect watching the state.
  const run = async (prev: ActionState, formData: FormData): Promise<ActionState> => {
    const result = await action(prev, formData);
    if (result?.ok) {
      if (result.reveal) {
        setRevealed(result.reveal);
        router.refresh();
      } else {
        onClose();
        if (result.redirectTo) router.push(result.redirectTo);
        else router.refresh();
      }
    }
    return result;
  };
  const [state, formAction, pending] = useActionState(run, null);

  const watchedNames = new Set(fields.map((f) => f.showWhen?.field).filter(Boolean) as string[]);
  const [watched, setWatched] = useState<Record<string, string>>(() =>
    Object.fromEntries([...watchedNames].map((name) => [name, String(values[name] ?? "")])),
  );

  if (revealed) {
    return (
      <div className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-navy">Copy this now</h2>
        <p className="mt-1 text-sm text-ink-2">It is shown once and cannot be recovered later.</p>
        <code className="mt-4 block break-all rounded-xl border border-line bg-shell p-3 text-[13px]">{revealed}</code>
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="flex max-h-[calc(100dvh-24px)] flex-col"
      onChange={(event) => {
        const target = event.target as unknown as HTMLInputElement | HTMLSelectElement;
        if (watchedNames.has(target.name)) setWatched((w) => ({ ...w, [target.name]: target.value }));
      }}
    >
      <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-lg font-semibold text-navy">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 rounded-full p-2 text-ink-2 hover:bg-shell">
          <X size={18} aria-hidden />
        </button>
      </header>

      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 overflow-y-auto px-5 py-4 sm:grid-cols-2 sm:px-6">
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {fields.map((field) => {
          if (field.showWhen && !field.showWhen.in.includes(watched[field.showWhen.field] ?? "")) return null;
          const id = `${uid}-${field.name}`;
          const error = state?.fieldErrors?.[field.name];
          const value = values[field.name];
          const wide = field.wide || field.type === "textarea";
          return (
            <div key={field.name} className={cn("min-w-0", wide && "sm:col-span-2")}>
              {field.type === "checkbox" ? (
                <label htmlFor={id} className="flex min-h-10 items-center gap-2.5 text-sm text-ink">
                  <input id={id} name={field.name} type="checkbox" defaultChecked={Boolean(value)} className="size-4 accent-[var(--navy)]" />
                  {field.label}
                </label>
              ) : (
                <>
                  <label htmlFor={id} className="mb-1 block text-xs font-semibold text-ink-2">
                    {field.label}
                    {field.required && <span className="text-crimson"> *</span>}
                  </label>
                  <FieldInput field={field} id={id} value={value} invalid={Boolean(error)} />
                </>
              )}
              {field.hint && !error && <p className="mt-1 text-xs text-ink-3">{field.hint}</p>}
              {error && (
                <p className="mt-1 text-xs font-semibold text-crit" role="alert">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-shell/50 px-5 py-3 sm:px-6">
        {state?.error && (
          <p className="mr-auto text-[13px] font-semibold text-crit" role="alert">
            {state.error}
          </p>
        )}
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </footer>
    </form>
  );
}

function FieldInput({ field, id, value, invalid }: { field: FieldDef; id: string; value: FormValues[string]; invalid: boolean }) {
  const common = {
    id,
    name: field.name,
    required: field.required,
    "aria-invalid": invalid || undefined,
    defaultValue: value == null || typeof value === "boolean" ? "" : String(value),
  };
  if (field.type === "select") {
    return (
      <select {...common} className={cn(inputClass, "h-10 pr-8")}>
        {!field.required && <option value="">—</option>}
        {field.required && common.defaultValue === "" && <option value="">Select…</option>}
        {field.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  if (field.type === "textarea") {
    return <textarea {...common} rows={3} placeholder={field.placeholder} className={cn(inputClass, "py-2")} />;
  }
  const type =
    field.type === "money" ? "number" : field.type === "datetime" ? "datetime-local" : (field.type ?? "text");
  const input = (
    <input
      {...common}
      type={type}
      placeholder={field.placeholder}
      inputMode={field.type === "money" || field.type === "number" ? "numeric" : field.type === "tel" ? "tel" : undefined}
      min={field.type === "money" || field.type === "number" ? 0 : undefined}
      step={field.type === "money" || field.type === "number" ? 1 : undefined}
      autoComplete="off"
      className={cn(inputClass, "h-10", field.type === "money" && "pl-7")}
    />
  );
  if (field.type !== "money") return input;
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3">₹</span>
      {input}
    </div>
  );
}

export type { ReactNode };
