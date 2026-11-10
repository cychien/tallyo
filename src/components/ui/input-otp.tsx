import { OTPInput, OTPInputContext } from "input-otp";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ClipboardEvent, type ComponentProps, createContext, type CSSProperties, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { cx } from "../../lib/cx.js";

/**
 * A one-time code, one box per digit: a focus ring that slides between boxes, digits that land with a
 * spring, a sweep over pasted digits, a wave while the code is checked, and a bounce once it is accepted.
 * Pasting a whole message finds the code in it. Motion stops under prefers-reduced-motion.
 */
type Sweep = { readonly id: number; readonly from: number; readonly to: number; readonly tone: "paste" | "success" };

interface Status {
  readonly invalid: boolean;
  readonly success: boolean;
  readonly sweep: Sweep | null;
  readonly landing: boolean;
}

const StatusContext = createContext<Status>({ invalid: false, success: false, sweep: null, landing: false });

const SWEEP_TIMING = { paste: { duration: 0.4, stagger: 0.045 }, success: { duration: 0.42, stagger: 0.048 } } as const;
const RING_TRAVEL = 0.42;
const DIGIT_SPRING = { type: "spring", duration: 0.3, bounce: 0.2 } as const;
const DIGITS = "^[0-9\\u0660-\\u0669\\u06f0-\\u06f9]+$";

type RingBox = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

function westernDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16));
}

/** The code in pasted text: a run of the right length if there is one ("123 456", "123-456" count), else all digits. */
function codeIn(pasted: string, maxLength: number): string {
  const runs = (westernDigits(pasted.normalize("NFKC")).match(/\d(?:[\s‐‑–-]?\d)*/g) ?? []).map((run) => run.replace(/\D/g, ""));
  return runs.find((run) => run.length === maxLength) ?? runs.join("");
}

function pasteInto(value: string, pasted: string, maxLength: number, start: number, end: number) {
  const digits = codeIn(pasted, maxLength);
  if (!digits) return null;
  const whole = digits.length >= maxLength;
  const from = whole ? 0 : start;
  const next = (value.slice(0, from) + digits + value.slice(whole ? value.length : end)).slice(0, maxLength);
  return { next, from, to: Math.min(from + digits.length, maxLength) };
}

export function InputOTP({
  className,
  containerClassName,
  "aria-invalid": ariaInvalid,
  value,
  defaultValue,
  onChange,
  onPaste,
  onPasteCapture,
  success = false,
  maxLength,
  children,
  ...props
}: Omit<ComponentProps<typeof OTPInput>, "render" | "children"> & {
  readonly children?: ReactNode;
  readonly containerClassName?: string;
  readonly success?: boolean;
}) {
  const invalid = ariaInvalid === true || ariaInvalid === "true";
  const reduceMotion = useReducedMotion();
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const sweepId = useRef(0);
  const [written, setWritten] = useState(0);
  const [held, setHeld] = useState(typeof defaultValue === "string" ? defaultValue : "");
  const current = value ?? held;

  const startSweep = (from: number, to: number, tone: Sweep["tone"]) => {
    sweepId.current += 1;
    setSweep({ id: sweepId.current, from, to, tone });
  };
  const commit = (next: string) => {
    if (value === undefined) setHeld(next);
    onChange?.(next);
  };
  const handleChange = (typed: string) => {
    const next = westernDigits(typed);
    if (!reduceMotion && next.length - current.length > 1) startSweep(current.length, next.length, "paste");
    commit(next);
  };
  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    onPasteCapture?.(event);
    onPaste?.(event);
    event.stopPropagation();
    if (event.defaultPrevented) return;
    event.preventDefault();
    const input = event.currentTarget;
    if (input.readOnly) return;
    const pasted = pasteInto(current, event.clipboardData.getData("text/plain"), maxLength, input.selectionStart ?? current.length, input.selectionEnd ?? current.length);
    if (!pasted || pasted.next === current) return;
    flushSync(() => {
      if (!reduceMotion) startSweep(pasted.from, pasted.to, "paste");
      commit(pasted.next);
    });
    const { length } = input.value;
    input.setSelectionRange(Math.min(length, maxLength - 1), length);
  };

  useEffect(() => {
    if (!success || reduceMotion) return;
    sweepId.current += 1;
    setSweep({ id: sweepId.current, from: 0, to: maxLength, tone: "success" });
  }, [success, maxLength, reduceMotion]);

  useEffect(() => {
    if (!sweep) return;
    const { duration, stagger } = SWEEP_TIMING[sweep.tone];
    const span = duration + stagger * (sweep.to - sweep.from);
    const timers = [window.setTimeout(() => setSweep(null), span * 1000), window.setTimeout(() => setWritten(sweep.id), stagger * (sweep.to - sweep.from - 1) * 1000)];
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [sweep]);

  const landing = sweep?.tone === "paste" && written !== sweep.id;

  return (
    <StatusContext.Provider value={{ invalid, success, sweep, landing }}>
      <OTPInput
        data-success={success || undefined}
        aria-invalid={ariaInvalid}
        value={current}
        onChange={handleChange}
        onPasteCapture={handlePaste}
        maxLength={maxLength}
        containerClassName={cx("flex w-full items-center [--otp-radius:var(--radius-lg)] [direction:ltr] has-disabled:opacity-50", containerClassName)}
        spellCheck={false}
        className={cx("caret-transparent selection:bg-transparent selection:text-transparent disabled:cursor-not-allowed", className)}
        {...props}
        dir="ltr"
        inputMode="numeric"
        pattern={DIGITS}
      >
        {children}
        <InputOTPRing />
      </OTPInput>
    </StatusContext.Provider>
  );
}

function InputOTPRing() {
  const context = useContext(OTPInputContext);
  const { invalid, sweep, landing } = useContext(StatusContext);
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<RingBox | null>(null);
  const wasShown = useRef(false);

  const slots = context?.slots ?? [];
  let first = -1;
  let last = -1;
  for (const [index, slot] of slots.entries()) {
    if (!slot.isActive) continue;
    if (first === -1) first = index;
    last = index;
  }
  const complete = slots.length > 0 && slots.every((slot) => Boolean(slot.char));
  const shown = first !== -1 && (!complete || last > first || landing);

  const measure = useCallback(() => {
    const container = ref.current?.closest("[data-input-otp-container]");
    const from = container?.querySelector(`[data-slot="input-otp-slot"][data-index="${first}"]`);
    const to = container?.querySelector(`[data-slot="input-otp-slot"][data-index="${last}"]`);
    if (!container || !from || !to) return;
    const row = container.getBoundingClientRect();
    const head = from.getBoundingClientRect();
    const tail = to.getBoundingClientRect();
    setBox({ x: head.left - row.left, y: head.top - row.top, width: tail.right - head.left, height: head.height });
  }, [first, last]);

  useLayoutEffect(() => {
    if (!shown) return;
    measure();
    const container = ref.current?.closest("[data-input-otp-container]");
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [shown, measure]);

  const jump = !wasShown.current;
  useEffect(() => {
    wasShown.current = shown && box !== null;
  });

  const spring = reduceMotion ? { duration: 0 } : { type: "spring" as const, duration: sweep ? RING_TRAVEL : 0.3, bounce: 0.18 };
  const move = jump ? { duration: 0 } : spring;

  return (
    <motion.span
      ref={ref}
      aria-hidden
      initial={false}
      animate={{ x: box?.x ?? 0, y: box?.y ?? 0, width: box?.width ?? 0, height: box?.height ?? 0, opacity: shown && box ? 1 : 0 }}
      transition={{ x: move, y: move, width: move, height: move, opacity: reduceMotion ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
      className={cx(
        "pointer-events-none absolute top-0 left-0 z-20 rounded-(--otp-radius)",
        invalid ? "shadow-[inset_0_0_0_1px_var(--color-danger),0_0_0_3px_var(--color-danger-soft)]" : "shadow-focus",
      )}
    />
  );
}

export function InputOTPGroup({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("flex w-full min-w-0 items-center gap-2", className)} {...props} />;
}

export function InputOTPSlot({ index, className, style, ...props }: ComponentProps<"div"> & { readonly index: number }) {
  const context = useContext(OTPInputContext);
  const { invalid, success, sweep, landing } = useContext(StatusContext);
  const { char, isActive } = context?.slots[index] ?? {};
  const swept = sweep !== null && index >= sweep.from && index < sweep.to;
  const complete = context?.slots.every((slot) => Boolean(slot.char)) ?? false;
  const reduceMotion = useReducedMotion();
  const delay = swept && sweep?.tone === "paste" ? (index - sweep.from) * SWEEP_TIMING.paste.stagger : 0;

  return (
    <div
      data-slot="input-otp-slot"
      data-active={isActive}
      data-index={index}
      className={cx(
        "relative flex h-[52px] min-w-0 flex-1 items-center justify-center rounded-(--otp-radius) bg-white text-22 font-semibold tabular-nums text-ink shadow-field outline-none data-[active=true]:z-10",
        swept && sweep?.tone === "success" && "otp-bounce",
        className,
      )}
      style={{ ...style, "--otp-trail-index": sweep ? index - sweep.from : 0, "--otp-land": `${delay}s` } as CSSProperties}
      {...props}
    >
      {swept && sweep ? (
        <span key={`${sweep.id}-${index}`} aria-hidden className={cx("pointer-events-none absolute inset-0 rounded-(--otp-radius)", sweep.tone === "success" ? "otp-trail-success" : "otp-trail")} />
      ) : null}
      <span className={cx("relative grid place-items-center [perspective:240px]", complete && !invalid && !success && !landing && "otp-processing")} style={{ "--otp-wave-index": index } as CSSProperties}>
        <span aria-hidden className={cx("col-start-1 row-start-1 size-1.5 rounded-full bg-line-4 transition-opacity delay-(--otp-land) duration-150 ease-out motion-reduce:transition-none", char ? "opacity-0" : "opacity-100")} />
        <AnimatePresence initial={false} custom={delay}>
          {char ? (
            <motion.span
              key={`${index}-${char}`}
              custom={delay}
              initial={reduceMotion ? false : { opacity: 0, transform: "translateY(6px) rotateX(-35deg)", filter: "blur(2px)" }}
              animate={{ opacity: 1, transform: "translateY(0px) rotateX(0deg)", filter: "blur(0px)" }}
              exit="leave"
              variants={{
                leave: (after: number) =>
                  reduceMotion
                    ? { opacity: 0, transition: { duration: 0 } }
                    : { opacity: 0, transform: "translateY(-2px) rotateX(15deg)", filter: "blur(2px)", transition: { ...DIGIT_SPRING, delay: after } },
              }}
              transition={reduceMotion ? { duration: 0 } : { ...DIGIT_SPRING, delay }}
              style={{ transformOrigin: "center bottom", transformStyle: "preserve-3d" }}
              className="col-start-1 row-start-1"
            >
              {char}
            </motion.span>
          ) : null}
        </AnimatePresence>
      </span>
    </div>
  );
}
