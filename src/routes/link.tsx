import { Alert02Icon, CheckmarkCircle02Icon, FingerPrintIcon, SmartPhone01Icon } from "@hugeicons/core-free-icons";
import { useLinkDevice, useSession } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { SplitLayout } from "../components/split-layout.js";
import { Step } from "../components/step.js";
import { Button, ButtonLink } from "../components/ui/button.js";
import { CodeBlock } from "../components/ui/feedback.js";
import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": {
    yourAccount: "你的帳號",
    section: "連結裝置",
    noCode: "找不到新裝置的代碼",
    noCodeBody: "這個連結少了新裝置的代碼。請在新裝置上重新顯示 QR code，再掃描一次。",
    link: "連結裝置",
    signInFirst: "要在這台裝置登入 Tallyo，才能連結新裝置。",
    confirmTitle: "連結 {device}？",
    cancel: "取消",
    linkBiometric: "用 Face ID 或 Touch ID 連結",
    confirmBody: "連結後，它就能以 {account} 的身分，把請求送給你電腦上的 agent。只連結你帶在身邊的裝置。",
    confirming: "請用 Face ID 或 Touch ID 確認…",
    linked: "{device} 已連結",
    done: "完成",
    linkedBody: "它現在可以使用你的 agent 了。",
    onComputer: "在電腦上完成連結",
    onComputerBody: "這個瀏覽器無法用 Face ID 或 Touch ID 確認。請在你的電腦上執行：",
    failed: "沒有連結成功",
    retry: "再試一次",
    checking: "正在確認新裝置…",
  },
  "zh-CN": {
    yourAccount: "你的账号",
    section: "关联设备",
    noCode: "找不到新设备的代码",
    noCodeBody: "这个链接缺少新设备的代码。请在新设备上重新显示二维码，再扫一次。",
    link: "关联设备",
    signInFirst: "需要先在这台设备上登录 Tallyo，才能关联新设备。",
    confirmTitle: "关联 {device}？",
    cancel: "取消",
    linkBiometric: "用 Face ID 或 Touch ID 关联",
    confirmBody: "关联后，它就能以 {account} 的身份，把请求发送给你电脑上的 agent。只关联你随身携带的设备。",
    confirming: "请用 Face ID 或 Touch ID 确认…",
    linked: "{device} 已关联",
    done: "完成",
    linkedBody: "它现在可以使用你的 agent 了。",
    onComputer: "在电脑上完成关联",
    onComputerBody: "这个浏览器无法用 Face ID 或 Touch ID 确认。请在你的电脑上运行：",
    failed: "关联失败",
    retry: "再试一次",
    checking: "正在确认新设备…",
  },
  en: {
    yourAccount: "your account",
    section: "Link a device",
    noCode: "The new device's code is missing",
    noCodeBody: "This link is missing the new device's code. Show the QR code on the new device again and scan it once more.",
    link: "Link a device",
    signInFirst: "Sign in to Tallyo on this device to link a new one.",
    confirmTitle: "Link {device}?",
    cancel: "Cancel",
    linkBiometric: "Link with Face ID or Touch ID",
    confirmBody: "Once linked, it can send requests to the agent on your computer as {account}. Only link devices you keep with you.",
    confirming: "Confirm with Face ID or Touch ID…",
    linked: "{device} is linked",
    done: "Done",
    linkedBody: "It can now use your agent.",
    onComputer: "Finish linking on your computer",
    onComputerBody: "This browser can't confirm with Face ID or Touch ID. Run this on your computer:",
    failed: "Linking didn't work",
    retry: "Try again",
    checking: "Checking the new device…",
  },
});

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
  const account = session.status === "signed-in" ? session.user.email : m("yourAccount");

  return (
    <SplitLayout>
      <section aria-label={m("section")}>
        {!target ? (
          <Step icon={Alert02Icon} tone="danger" title={m("noCode")}>
            {m("noCodeBody")}
          </Step>
        ) : !available ? (
          <Step icon={SmartPhone01Icon} title={m("link")}>
            {m("signInFirst")}
          </Step>
        ) : state.step === "confirm" ? (
          <Step
            icon={SmartPhone01Icon}
            title={m("confirmTitle", { device: state.device.name })}
            actions={
              <>
                <ButtonLink to="/" size="lg">
                  {m("cancel")}
                </ButtonLink>
                <Button variant="primary" size="lg" icon={FingerPrintIcon} onClick={() => void confirm()}>
                  {m("linkBiometric")}
                </Button>
              </>
            }
          >
            {m.rich("confirmBody", { account: <b className="font-medium break-all text-ink-2">{account}</b> })}
          </Step>
        ) : state.step === "linking" ? (
          <Step icon={FingerPrintIcon} title={m("confirming")} />
        ) : state.step === "linked" ? (
          <Step
            icon={CheckmarkCircle02Icon}
            tone="brand"
            title={m("linked", { device: state.name })}
            actions={
              <ButtonLink to="/" variant="primary" size="lg">
                {m("done")}
              </ButtonLink>
            }
          >
            {m("linkedBody")}
          </Step>
        ) : state.step === "on-computer" ? (
          <Step icon={SmartPhone01Icon} title={m("onComputer")}>
            {m("onComputerBody")}
            <CodeBlock value={state.command} wrap className="mt-4" />
          </Step>
        ) : state.step === "error" ? (
          <Step
            icon={Alert02Icon}
            tone="danger"
            title={m("failed")}
            actions={
              <Button size="lg" onClick={() => void check(target)}>
                {m("retry")}
              </Button>
            }
          >
            <span role="alert">{state.message}</span>
          </Step>
        ) : (
          <Step icon={SmartPhone01Icon} title={m("checking")} />
        )}
      </section>
    </SplitLayout>
  );
}
