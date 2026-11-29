import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { useEffect, useState } from "react";

import cheer from "../../assets/brand/mascot-cheer.webp";
import { Button } from "../../components/ui/button.js";
import { messages } from "../../i18n/index.js";
import { isStandalone } from "./push.js";
import { usePhonePush } from "./settings.js";

const m = messages({
  "zh-TW": { title: "最後一步：開啟通知", body: "有新訂單、新來源時，馬上推播到這支手機。", enable: "開啟通知", later: "之後再說" },
  "zh-CN": { title: "最后一步：开启通知", body: "有新订单、新来源时，立即推送到这台手机。", enable: "开启通知", later: "之后再说" },
  en: { title: "One last step: turn on notifications", body: "Get a push on this phone the moment a new order or source comes in.", enable: "Turn on notifications", later: "Maybe later" },
});

const DISMISSED = "tallyo:push-prompt-dismissed";

/**
 * The last step after adding Tallyo to a phone's home screen: the first time it opens there, ask
 * to turn notifications on, so nobody has to find the setting. 之後再說 keeps it from asking again
 * on this phone; settings still has the button.
 */
export function EnablePushSheet() {
  const push = usePhonePush();
  const [open, setOpen] = useState(false);
  const eligible =
    push.place === "ready" &&
    isStandalone() &&
    push.settings !== undefined &&
    push.settings.pushKey !== null &&
    !push.subscribed &&
    typeof Notification !== "undefined" &&
    Notification.permission === "default" &&
    !dismissed();

  useEffect(() => {
    if (eligible) setOpen(true);
  }, [eligible]);

  const later = () => {
    try {
      localStorage.setItem(DISMISSED, new Date().toISOString());
    } catch {
      // storage blocked: it asks again next launch
    }
    setOpen(false);
  };

  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => (next ? setOpen(true) : later())}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-ink/36 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDialog.Popup className="fixed inset-x-2 bottom-2 z-50 rounded-[30px] bg-white px-5 pt-2 pb-[max(22px,env(safe-area-inset-bottom))] shadow-dialog outline-none transition-transform duration-300 ease-out data-ending-style:translate-y-full data-starting-style:translate-y-full">
          <div className="mx-auto h-[5px] w-9 rounded-full bg-line-3" />
          <div className="grid justify-items-center gap-2.5 pt-2.5 text-center">
            <img src={cheer} alt="" width={288} height={288} decoding="async" className="-mb-1 w-[92px]" />
            <BaseDialog.Title className="text-17 font-semibold tracking-[-0.01em] text-ink">{m("title")}</BaseDialog.Title>
            <BaseDialog.Description className="text-13 text-mute">{m("body")}</BaseDialog.Description>
            {push.error ? (
              <p role="alert" className="text-12.5 text-danger">
                {push.error}
              </p>
            ) : null}
            <Button
              variant="primary"
              size="lg"
              className="mt-1.5 w-full"
              loading={push.busy}
              onClick={async () => {
                await push.enable();
                if (Notification.permission !== "default") setOpen(false);
              }}
            >
              {m("enable")}
            </Button>
            <Button variant="ghost" onClick={later}>
              {m("later")}
            </Button>
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED) !== null;
  } catch {
    return false;
  }
}
