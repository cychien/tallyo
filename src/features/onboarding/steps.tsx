import { auth } from "../../auth/client.js";
import { SplitFooterButton } from "../../components/split-layout.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";

const m = messages({
  "zh-TW": { step: "第 {step} 步，共 {total} 步", help: "需要協助？", signOut: "登出" },
  "zh-CN": { step: "第 {step} 步，共 {total} 步", help: "需要帮助？", signOut: "退出登录" },
  en: { step: "Step {step} of {total}", help: "Need help?", signOut: "Sign out" },
});

/** The dashes above an onboarding step: done and current steps are green. */
export function StepDots({ step, total }: { readonly step: number; readonly total: number }) {
  return (
    <div role="img" aria-label={m("step", { step, total })} className="mb-[22px] flex items-center gap-1.5">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={cx("h-1 w-[22px] rounded-[2px]", i < step ? "bg-brand" : "bg-[#e6e3dd]")} />
      ))}
    </div>
  );
}

/** Every onboarding step's footer: asking for help, then signing out. Help is a placeholder for now. */
export function OnboardingFooter() {
  return (
    <>
      <SplitFooterButton>{m("help")}</SplitFooterButton>
      <SignOutLink />
    </>
  );
}

export function SignOutLink() {
  return <SplitFooterButton onClick={() => void auth.signOut()}>{m("signOut")}</SplitFooterButton>;
}
