import { useState } from "react";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A form's edits over a saved value. When the saved value changes underneath (a save, or an agent),
 * an untouched form follows it; one with edits keeps them.
 */
export function useDraft<T>(saved: T): readonly [T, (next: T) => void, boolean] {
  const [draft, setDraft] = useState(saved);
  const [base, setBase] = useState(saved);
  if (!same(base, saved)) {
    setBase(saved);
    if (same(draft, base)) setDraft(saved);
  }
  return [draft, setDraft, !same(draft, saved)];
}
