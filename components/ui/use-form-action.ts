"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { ActionState, FormAction } from "@/lib/action-state";

/**
 * Submits a form to a server action without letting the browser reset it.
 *
 * A form wired with `action={…}` is reset when the action finishes, whatever the outcome — so a
 * save the server refuses would wipe everything the person typed. Submitting by hand keeps the
 * fields as they are, and the message appears beside them.
 */
export function useFormAction(action: FormAction, onSuccess?: (result: NonNullable<ActionState>) => void) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await action(state, formData);
      setState(result);
      if (result?.ok) onSuccess?.(result);
    });
  };
  return { state, pending, onSubmit };
}
