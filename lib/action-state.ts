/** What every form-backed server action returns. `null` is the state before the first submit. */
export type ActionState = {
  ok: boolean;
  /** A message for the whole form. */
  error?: string;
  /** Messages keyed by field name. */
  fieldErrors?: Record<string, string>;
  /** Where to go after a successful save, when not staying on the page. */
  redirectTo?: string;
  /** Something to show once, e.g. a newly created API key. */
  reveal?: string;
} | null;

export type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;
