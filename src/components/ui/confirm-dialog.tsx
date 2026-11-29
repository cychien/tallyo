import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";

import { messages } from "../../i18n/index.js";
import { Button } from "./button.js";
import { Field, FormError, Input } from "./field.js";
import { Dialog } from "./overlay.js";

const m = messages({
  "zh-TW": { cancel: "取消", typeToConfirm: "輸入「{text}」確認" },
  "zh-CN": { cancel: "取消", typeToConfirm: "输入“{text}”以确认" },
  en: { cancel: "Cancel", typeToConfirm: "Type “{text}” to confirm" },
});

/**
 * Asks before something that cannot be undone. With `typeToConfirm`, the button stays off until
 * that text (a site or organization name) is typed again.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  typeToConfirm,
  tone = "danger",
  busy = false,
  error,
  onConfirm,
  children,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly confirmLabel: string;
  readonly typeToConfirm?: string | undefined;
  readonly tone?: "danger" | "primary";
  readonly busy?: boolean;
  readonly error?: unknown;
  readonly onConfirm: () => void;
  readonly children?: ReactNode;
}) {
  const inputId = useId();
  const [typed, setTyped] = useState("");
  useEffect(() => {
    if (!open) setTyped("");
  }, [open]);
  const ready = typeToConfirm === undefined || typed.trim() === typeToConfirm.trim();
  const hasBody = Boolean(children) || typeToConfirm !== undefined || Boolean(error);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !busy) onConfirm();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      width={460}
      footer={
        <form id={inputId} onSubmit={submit} className="contents">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m("cancel")}
          </Button>
          <Button type="submit" variant={tone === "danger" ? "danger" : "primary"} disabled={!ready} loading={busy}>
            {confirmLabel}
          </Button>
        </form>
      }
    >
      {hasBody ? (
        <div className="grid gap-3">
          {children}
          {typeToConfirm !== undefined ? (
            <Field label={m("typeToConfirm", { text: typeToConfirm })} htmlFor={`${inputId}-text`}>
              <Input id={`${inputId}-text`} form={inputId} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoFocus placeholder={typeToConfirm} />
            </Field>
          ) : null}
          <FormError error={error} />
        </div>
      ) : null}
    </Dialog>
  );
}
