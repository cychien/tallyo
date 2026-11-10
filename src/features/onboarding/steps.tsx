import { auth } from "../../auth/client.js";
import { SplitFooterButton } from "../../components/split-layout.js";
import { cx } from "../../lib/cx.js";

/** The dashes above an onboarding step: done and current steps are green. */
export function StepDots({ step, total }: { readonly step: number; readonly total: number }) {
  return (
    <div role="img" aria-label={`第 ${step} 步，共 ${total} 步`} className="mb-[22px] flex items-center gap-1.5">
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
      <SplitFooterButton>需要協助？</SplitFooterButton>
      <SignOutLink />
    </>
  );
}

export function SignOutLink() {
  return <SplitFooterButton onClick={() => void auth.signOut()}>登出</SplitFooterButton>;
}
