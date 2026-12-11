import { useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { AddSquareIcon, Share03Icon } from "@hugeicons/core-free-icons";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { encode } from "uqr";

import appIcon from "../../assets/brand/app-icon.webp";
import mark from "../../assets/brand/mark.webp";
import { Icon, type IconData } from "../../components/icon.js";
import { StatusPill } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { SettingsCard } from "../../components/ui/card.js";
import { Segmented, Switch } from "../../components/ui/choice.js";
import { Dialog } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { PREVIEW, previewOff } from "../../lib/preview.js";
import { KindIcon } from "./kind-icon.js";
import { currentEndpoint, PushDenied, type PushPlace, pushPlace, subscribe, unsubscribe } from "./push.js";

const m = messages({
  "zh-TW": {
    blocked: "通知被封鎖了，請到手機的設定裡允許 Tallyo 傳送通知。",
    failed: "沒有開成功，請再試一次。",
    where: "送到哪裡",
    web: "Tallyo 網頁版",
    on: "已開啟",
    thisPhone: "這支手機",
    remove: "移除",
    phone: "手機",
    enable: "開啟通知",
    setUpPhone: "設定手機推播",
    unsupported: "這個瀏覽器收不到推播，請改用 Safari 或 Chrome 打開 Tallyo",
    ready: "有好消息時推播到這支手機",
    addToHome: "將 Tallyo 加到主畫面",
    tapShare: "點下方的{share}",
    share: "分享",
    choose: "選{add}",
    addHome: "加入主畫面",
    scrollDown: "沒看到的話往下滑",
    openFromHome: "從主畫面打開 Tallyo",
    asksOnOpen: "一打開就會問你要不要開啟通知",
    kinds: "通知類型",
    pushTitle: "在手機上收推播",
    done: "完成",
    openSafari: "用 Safari 打開",
    openSafariSub: "掃描後會在 Safari 開啟 Tallyo。用其他瀏覽器的話，請改用 Safari。",
    addHomeSub: "點下方的{share}，往下滑選{add}。",
    openFromHomeSub: "一打開就會問你要不要開啟通知，選「允許」。需要 iOS 16.4 以上。",
    openChrome: "用 Chrome 打開",
    openChromeSub: "掃描後會在 Chrome 開啟 Tallyo 的通知設定。",
    enableSub: "按「開啟通知」，再按「允許」。",
    qr: "用手機相機掃描，打開 Tallyo 的通知設定",
  },
  "zh-CN": {
    blocked: "通知已被屏蔽，请在手机设置里允许 Tallyo 发送通知。",
    failed: "开启失败，请再试一次。",
    where: "推送到哪里",
    web: "Tallyo 网页版",
    on: "已开启",
    thisPhone: "这台手机",
    remove: "移除",
    phone: "手机",
    enable: "开启通知",
    setUpPhone: "设置手机推送",
    unsupported: "这个浏览器无法接收推送，请改用 Safari 或 Chrome 打开 Tallyo",
    ready: "有好消息时推送到这台手机",
    addToHome: "将 Tallyo 添加到主屏幕",
    tapShare: "点击下方的{share}",
    share: "分享",
    choose: "选择{add}",
    addHome: "添加到主屏幕",
    scrollDown: "没看到的话向下滑动",
    openFromHome: "从主屏幕打开 Tallyo",
    asksOnOpen: "打开后会询问你是否开启通知",
    kinds: "通知类型",
    pushTitle: "在手机上接收推送",
    done: "完成",
    openSafari: "用 Safari 打开",
    openSafariSub: "扫码后会在 Safari 中打开 Tallyo。如果用的是其他浏览器，请改用 Safari。",
    addHomeSub: "点击下方的{share}，向下滑动选择{add}。",
    openFromHomeSub: "打开后会询问你是否开启通知，选择“允许”。需要 iOS 16.4 或以上版本。",
    openChrome: "用 Chrome 打开",
    openChromeSub: "扫码后会在 Chrome 中打开 Tallyo 的通知设置。",
    enableSub: "点击“开启通知”，再点击“允许”。",
    qr: "用手机相机扫码，打开 Tallyo 的通知设置",
  },
  en: {
    blocked: "Notifications are blocked. Allow Tallyo to send notifications in your phone's settings.",
    failed: "That didn't work. Please try again.",
    where: "Where they go",
    web: "Tallyo on the web",
    on: "On",
    thisPhone: "This phone",
    remove: "Remove",
    phone: "Phone",
    enable: "Turn on notifications",
    setUpPhone: "Set up phone push",
    unsupported: "This browser can't receive push notifications. Open Tallyo in Safari or Chrome instead",
    ready: "Push good news to this phone",
    addToHome: "Add Tallyo to your home screen",
    tapShare: "Tap {share} below",
    share: "Share",
    choose: "Choose {add}",
    addHome: "Add to Home Screen",
    scrollDown: "Scroll down if you don't see it",
    openFromHome: "Open Tallyo from the home screen",
    asksOnOpen: "It asks right away whether to turn on notifications",
    kinds: "Notification types",
    pushTitle: "Get push notifications on your phone",
    done: "Done",
    openSafari: "Open in Safari",
    openSafariSub: "Scanning opens Tallyo in Safari. If another browser opens, switch to Safari.",
    addHomeSub: "Tap {share} below, scroll down and choose {add}.",
    openFromHomeSub: "It asks right away whether to turn on notifications; choose “Allow”. Requires iOS 16.4 or later.",
    openChrome: "Open in Chrome",
    openChromeSub: "Scanning opens Tallyo's notification settings in Chrome.",
    enableSub: "Tap “Turn on notifications”, then “Allow”.",
    qr: "Scan with your phone's camera to open Tallyo's notification settings",
  },
});

/** This browser and its push subscription, against what the server knows. */
export function usePhonePush() {
  const place = useMemo<PushPlace>(() => pushPlace(), []);
  const [endpoint, setEndpoint] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    void currentEndpoint().then(setEndpoint, () => setEndpoint(null));
  }, []);
  const settings = useActionQuery("getNotificationSettings", endpoint ? { endpoint } : {}, { enabled: endpoint !== undefined });
  const add = useActionMutation("addPushSubscription");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const enable = async () => {
    const key = settings.data?.pushKey;
    if (!key) return;
    setBusy(true);
    setError(null);
    try {
      const subscription = await subscribe(key);
      await add.mutateAsync(subscription);
      setEndpoint(subscription.endpoint);
    } catch (caught) {
      setError(caught instanceof PushDenied ? m("blocked") : m("failed"));
    } finally {
      setBusy(false);
    }
  };
  return { place, settings: settings.data, subscribed: Boolean(settings.data?.thisDevice), enable, busy, error };
}

export function DeliveryCard() {
  const { data } = useActionSuspenseQuery("getNotificationSettings", {});
  const push = usePhonePush();
  const remove = useActionMutation("removePushSubscription");
  const [guide, setGuide] = useState(false);
  const devices = push.settings?.devices ?? data.devices;
  const thisDevice = push.settings?.thisDevice ?? null;
  const needsPhone = push.place === "desktop" ? devices.length === 0 : !push.subscribed;

  return (
    <SettingsCard title={m("where")}>
      <ul className="-mx-5 -mt-1 -mb-5 divide-y divide-line-2 border-t border-line-2">
        <Row icon={<img src={mark} alt="" className="size-8" />} title={m("web")} />
        {devices.map((device) => (
          <Row
            key={device.id}
            icon={<AppIcon />}
            title={
              <>
                {device.device}
                <StatusPill>{m("on")}</StatusPill>
              </>
            }
            sub={device.id === thisDevice ? m("thisPhone") : undefined}
            end={
              <Button
                variant="ghost"
                size="xs"
                loading={remove.isPending && remove.variables?.id === device.id}
                onClick={() => {
                  if (device.id === thisDevice) void unsubscribe();
                  remove.mutate({ id: device.id });
                }}
              >
                {m("remove")}
              </Button>
            }
          />
        ))}
        {needsPhone ? (
          <Row
            icon={<AppIcon />}
            title={m("phone")}
            sub={push.error ?? (PREVIEW ? previewOff("push") : phoneHint(push.place))}
            error={push.error !== null}
            end={
              push.place === "ready" ? (
                <Button onClick={() => void push.enable()} loading={push.busy} disabled={!push.settings?.pushKey}>
                  {m("enable")}
                </Button>
              ) : push.place === "desktop" ? (
                <Button onClick={() => setGuide(true)}>{m("setUpPhone")}</Button>
              ) : undefined
            }
          >
            {push.place === "ios-browser" ? <HomeScreenSteps /> : null}
          </Row>
        ) : null}
      </ul>
      <PhonePushDialog open={guide} onOpenChange={setGuide} />
    </SettingsCard>
  );
}

function phoneHint(place: PushPlace): string {
  if (place === "unsupported") return m("unsupported");
  if (place === "ready") return m("ready");
  return m("addToHome");
}

function Row({
  icon,
  title,
  sub,
  end,
  error = false,
  children,
}: {
  readonly icon: ReactNode;
  readonly title: ReactNode;
  readonly sub?: string | undefined;
  readonly end?: ReactNode;
  readonly error?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <li className="px-5 py-3">
      <div className="flex min-h-[38px] items-center gap-3.5">
        <span className="grid size-[34px] shrink-0 place-items-center">{icon}</span>
        <div className="min-w-0 flex-1">
          <b className="flex items-center gap-2 text-13.5 font-medium text-ink">{title}</b>
          {sub ? <small className={cx("mt-0.5 block text-12 text-mute-2", error && "text-danger")}>{sub}</small> : null}
        </div>
        {end ? <div className="flex shrink-0 items-center gap-2">{end}</div> : null}
      </div>
      {children}
    </li>
  );
}

function AppIcon() {
  return (
    <span className="relative block size-[34px] overflow-hidden rounded-[9px] shadow-[0_1px_2px_rgb(28_27_25/0.08),0_3px_8px_-3px_rgb(28_27_25/0.14)]">
      <img src={appIcon} alt="" width={102} height={102} decoding="async" className="size-full" />
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[linear-gradient(180deg,rgb(255_255_255/0.24),rgb(255_255_255/0)_48%)] shadow-[inset_0_0_0_0.5px_rgb(28_27_25/0.14)]" />
    </span>
  );
}

/** On an iPhone in Safari: the three taps from here to a home screen app that can be notified. */
function HomeScreenSteps() {
  return (
    <ol className="mt-3 ml-12 grid gap-2.5 rounded-lg bg-sunk p-3.5 shadow-[inset_0_0_0_1px_var(--color-line)]">
      <Step n={1} title={m.rich("tapShare", { share: <Key icon={Share03Icon}>{m("share")}</Key> })} />
      <Step n={2} title={m.rich("choose", { add: <Key icon={AddSquareIcon}>{m("addHome")}</Key> })} sub={m("scrollDown")} />
      <Step n={3} title={m("openFromHome")} sub={m("asksOnOpen")} />
    </ol>
  );
}

export function KindsCard() {
  const { data } = useActionSuspenseQuery("getNotificationSettings", {});
  const set = useActionMutation("setNotificationKind");
  const [pending, setPending] = useState<Readonly<Record<string, boolean>>>({});
  return (
    <SettingsCard title={m("kinds")}>
      <ul className="-mx-5 -mt-1 -mb-5 divide-y divide-line-2 border-t border-line-2">
        {data.kinds.map((kind) => {
          const on = pending[kind.id] ?? kind.on;
          return (
            <li key={kind.id} className="flex min-h-[60px] items-center gap-3 px-5 py-2.5">
              <KindIcon kind={kind.id} size={30} />
              <div className="min-w-0 flex-1">
                <b className="block text-13.5 font-medium text-ink">{kind.label}</b>
                <span className="mt-0.5 block text-12.5 text-mute">{kind.example}</span>
              </div>
              <Switch
                checked={on}
                label={kind.label}
                onChange={(next) => {
                  setPending((current) => ({ ...current, [kind.id]: next }));
                  set.mutate(
                    { kind: kind.id, on: next },
                    {
                      onSettled: () =>
                        setPending((current) => {
                          const { [kind.id]: _done, ...rest } = current;
                          return rest;
                        }),
                    },
                  );
                }}
              />
            </li>
          );
        })}
      </ul>
    </SettingsCard>
  );
}

type Platform = "iphone" | "android";

/** From a computer: a QR code to this page on the phone, and what to tap there. */
function PhonePushDialog({ open, onOpenChange }: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void }) {
  const [platform, setPlatform] = useState<Platform>("iphone");
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m("pushTitle")}
      width={600}
      footer={
        <Button variant="primary" onClick={() => onOpenChange(false)}>
          {m("done")}
        </Button>
      }
    >
      <Segmented<Platform>
        value={platform}
        onChange={setPlatform}
        label={m("phone")}
        options={[
          { value: "iphone", label: "iPhone" },
          { value: "android", label: "Android" },
        ]}
      />
      <div className="mt-5 grid gap-7 pb-2 sm:grid-cols-[172px_minmax(0,1fr)]">
        <Qr value={`${window.location.origin}/settings/notifications`} />
        <ol className="grid content-start gap-4">
          {platform === "iphone" ? (
            <>
              <Step n={1} title={m("openSafari")} sub={m("openSafariSub")} big />
              <Step n={2} title={m("addHome")} sub={m.rich("addHomeSub", { share: <Key icon={Share03Icon}>{m("share")}</Key>, add: <Key icon={AddSquareIcon}>{m("addHome")}</Key> })} big />
              <Step n={3} title={m("openFromHome")} sub={m("openFromHomeSub")} big />
            </>
          ) : (
            <>
              <Step n={1} title={m("openChrome")} sub={m("openChromeSub")} big />
              <Step n={2} title={m("enable")} sub={m("enableSub")} big />
            </>
          )}
        </ol>
      </div>
    </Dialog>
  );
}

function Step({ n, title, sub, big = false }: { readonly n: number; readonly title: ReactNode; readonly sub?: ReactNode; readonly big?: boolean }) {
  return (
    <li className="flex gap-3">
      <span className={cx("grid shrink-0 place-items-center rounded-full bg-ink font-semibold text-white", big ? "size-6 text-12" : "size-[22px] text-11.5")}>{n}</span>
      <div className="min-w-0">
        <b className={cx("block text-ink", big ? "text-13.5 leading-6 font-semibold" : "text-13.5 leading-[22px] font-medium")}>{title}</b>
        {sub ? <p className="text-12.5 text-mute">{sub}</p> : null}
      </div>
    </li>
  );
}

function Key({ icon, children }: { readonly icon: IconData; readonly children: ReactNode }) {
  return (
    <span className="mx-0.5 inline-flex h-[22px] -translate-y-px items-center gap-1 rounded-[6px] bg-well px-[7px] align-middle text-12 font-medium text-ink-2">
      <Icon icon={icon} size={13} className="-translate-y-px text-[#3c6fd8]" />
      {children}
    </span>
  );
}

function Qr({ value }: { readonly value: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { border: 1 });
    return { size: qr.size, path: qr.data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("") };
  }, [value]);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={m("qr")}
      shapeRendering="crispEdges"
      className="mx-auto size-[172px] rounded-[14px] bg-white p-2.5 text-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}

