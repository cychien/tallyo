import { Alert02Icon, CheckmarkCircle02Icon, FingerPrintIcon, SmartPhone01Icon } from "@hugeicons/core-free-icons";
import { useLinkDevice, useSession } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";

import { Icon, type IconData } from "../components/icon.js";
import { SplitLayout } from "../components/split-layout.js";
import { Button, ButtonLink } from "../components/ui/button.js";
import { CodeBlock } from "../components/ui/feedback.js";
import { cx } from "../lib/cx.js";

export const Route = createFileRoute("/link")({
  staticData: {
    description:
      "Link a new device to the user's agents: the page a linked phone opens from the new device's QR code.",
  },
  component: LinkDevice,
});

/** The device id and commitment the QR put in the fragment, which never reaches a server. */
function scanned():
  | { readonly deviceId: string; readonly commitment: string }
  | undefined {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const deviceId = fragment.get("d");
  const commitment = fragment.get("c");
  return deviceId && commitment ? { deviceId, commitment } : undefined;
}

function LinkDevice() {
  const { available, state, check, confirm } = useLinkDevice();
  const session = useSession();
  const [target] = useState(scanned);
  useEffect(() => {
    if (available && target) void check(target);
  }, [available, target, check]);
  const account = session.status === "signed-in" ? session.user.email : "你的帳號";

  return (
    <SplitLayout>
      <section aria-label="連結裝置">
        {!target ? (
          <Step icon={Alert02Icon} tone="danger" title="找不到新裝置的代碼">
            這個連結少了新裝置的代碼。請在新裝置上重新顯示 QR code，再掃描一次。
          </Step>
        ) : !available ? (
          <Step icon={SmartPhone01Icon} title="連結裝置">
            要在這台裝置登入 Tallyo，才能連結新裝置。
          </Step>
        ) : state.step === "confirm" ? (
          <Step
            icon={SmartPhone01Icon}
            title={`連結 ${state.device.name}？`}
            actions={
              <>
                <ButtonLink to="/" size="lg">
                  取消
                </ButtonLink>
                <Button variant="primary" size="lg" icon={FingerPrintIcon} onClick={() => void confirm()}>
                  用 Face ID 或 Touch ID 連結
                </Button>
              </>
            }
          >
            連結後，它就能以 <b className="font-medium break-all text-ink-2">{account}</b> 的身分，把請求送給你電腦上的 agent。只連結你帶在身邊的裝置。
          </Step>
        ) : state.step === "linking" ? (
          <Step icon={FingerPrintIcon} title="請用 Face ID 或 Touch ID 確認…" />
        ) : state.step === "linked" ? (
          <Step
            icon={CheckmarkCircle02Icon}
            tone="brand"
            title={`${state.name} 已連結`}
            actions={
              <ButtonLink to="/" variant="primary" size="lg">
                完成
              </ButtonLink>
            }
          >
            它現在可以使用你的 agent 了。
          </Step>
        ) : state.step === "on-computer" ? (
          <Step icon={SmartPhone01Icon} title="在電腦上完成連結">
            這個瀏覽器無法用 Face ID 或 Touch ID 確認。請在你的電腦上執行：
            <CodeBlock value={state.command} wrap className="mt-4" />
          </Step>
        ) : state.step === "error" ? (
          <Step
            icon={Alert02Icon}
            tone="danger"
            title="沒有連結成功"
            actions={
              <Button size="lg" onClick={() => void check(target)}>
                再試一次
              </Button>
            }
          >
            <span role="alert">{state.message}</span>
          </Step>
        ) : (
          <Step icon={SmartPhone01Icon} title="正在確認新裝置…" />
        )}
      </section>
    </SplitLayout>
  );
}

const TONES = {
  neutral: "bg-well text-mute",
  brand: "bg-mist text-brand",
  danger: "bg-danger-soft text-danger",
} as const;

function Step({
  icon,
  tone = "neutral",
  title,
  children,
  actions,
}: {
  readonly icon: IconData;
  readonly tone?: keyof typeof TONES;
  readonly title: string;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <>
      <span className={cx("grid size-11 place-items-center rounded-[13px]", TONES[tone])}>
        <Icon icon={icon} size={22} />
      </span>
      <h1 className="mt-[22px] text-28 leading-[35px] font-semibold tracking-[-0.02em] break-words text-ink">{title}</h1>
      {children ? <div className="mt-2 text-14.5 leading-[23px] text-mute">{children}</div> : null}
      {actions ? <div className="mt-6 grid grid-cols-1 gap-2 min-[400px]:auto-cols-fr min-[400px]:grid-flow-col">{actions}</div> : null}
    </>
  );
}
