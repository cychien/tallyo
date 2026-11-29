import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { locale, messages } from "../i18n/index.js";
import { LanguageToggle } from "../i18n/switch.js";
import { cx } from "../lib/cx.js";
import { Mark, Wordmark } from "./brand.js";

const m = messages({
  "zh-TW": { privacy: "隱私權政策", terms: "服務條款", consent: "{action}即表示你同意 {terms} 與 {privacy}。", updated: "最後更新：{date}" },
  "zh-CN": { privacy: "隐私政策", terms: "服务条款", consent: "{action}即表示你同意 {terms} 与 {privacy}。", updated: "最后更新：{date}" },
  en: { privacy: "Privacy Policy", terms: "Terms of Service", consent: "By {action}, you agree to the {terms} and {privacy}.", updated: "Last updated: {date}" },
});

export const LEGAL_UPDATED = locale === "en" ? "November 8, 2026" : "2026 年 11 月 8 日";
export const LEGAL_CONTACT = "support@gettallyo.com";

/** 隱私權政策 and 服務條款, as the footers of the bare pages link them. */
export function LegalLinks() {
  return (
    <>
      <Link to="/privacy" className="rounded-sm transition-colors hover:text-ink-2">
        {m("privacy")}
      </Link>
      <Link to="/terms" className="rounded-sm transition-colors hover:text-ink-2">
        {m("terms")}
      </Link>
    </>
  );
}

/** The line under a sign-up button; the documents open in a new tab so the form keeps what was typed. */
export function TermsConsent({ action, className }: { readonly action: string; readonly className?: string | undefined }) {
  const link = "text-[#5e5b54] underline decoration-line-4 underline-offset-2 transition-colors hover:text-ink hover:decoration-mute-2";
  return (
    <p className={cx("text-center text-12 leading-[18px] text-mute-2", className)}>
      {m.rich("consent", {
        action,
        terms: (
          <Link to="/terms" target="_blank" rel="noopener" className={link}>
            {m("terms")}
          </Link>
        ),
        privacy: (
          <Link to="/privacy" target="_blank" rel="noopener" className={link}>
            {m("privacy")}
          </Link>
        ),
      })}
    </p>
  );
}

/** A legal document: the logo, the text in a readable column, and the bare pages' footer. */
export function LegalPage({ title, intro, children }: { readonly title: string; readonly intro: ReactNode; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper px-5 pt-6 pb-5 sm:px-14 sm:pt-10 sm:pb-6">
      <Link to="/" className="flex w-fit items-center gap-[9px] rounded-md">
        <Mark className="size-[30px]" />
        <Wordmark className="h-6" />
      </Link>
      <main className="mx-auto w-full max-w-[680px] pt-14 pb-20 sm:pt-20">
        <h1 className="text-28 leading-[35px] font-semibold tracking-[-0.02em] text-ink">{title}</h1>
        <p className="mt-2 text-12.5 text-mute-2">{m("updated", { date: LEGAL_UPDATED })}</p>
        <div className="mt-8 text-14.5 leading-[27px] text-ink-2">{intro}</div>
        <div className="mt-2">{children}</div>
      </main>
      <footer className="flex flex-wrap items-center gap-4 text-12 text-faint">
        <span className="mr-auto">© {new Date().getFullYear()} Tallyo</span>
        <LegalLinks />
        <LanguageToggle />
      </footer>
    </div>
  );
}

export function LegalSection({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="mt-10 text-14.5 leading-[27px] text-ink-2 [&_a]:text-brand [&_a]:underline [&_a]:decoration-brand-line [&_a]:underline-offset-2 [&_b]:font-medium [&_b]:text-ink [&>*+*]:mt-3">
      <h2 className="mb-3 text-17 leading-[24px] font-medium tracking-[-0.01em] text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function LegalList({ children }: { readonly children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 marker:text-ghost">{children}</ul>;
}

export function ContactEmail() {
  return <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>;
}
