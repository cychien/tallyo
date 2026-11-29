import { useChat, useDevices, useLinkDevice, useSession } from "@parlor/client/react";
import { useMemo, useState } from "react";
import { encode } from "uqr";

import { intlLocale, messages } from "../i18n/index.js";
import { PRIMARY, SECONDARY } from "./chat-items.js";
import { Spinner } from "./icons.js";
import { CommandBlock, Panel } from "./panel.js";

const m = messages({
  "zh-TW": {
    qr: "用來連結這個裝置的 QR code",
    linkThis: "連結這個裝置",
    linkIntro: "連結以在這個裝置使用 {host} 上的 AI agent。",
    expired: "代碼已過期，請重新產生",
    continueBiometric: "以 Face ID 或 Touch ID 繼續",
    noBiometric: "不使用生物辨識",
    scan: "用已經連結的手機掃描，或在已連結的裝置打開問 Tallyo，選「連結其他裝置」並輸入這組代碼：",
    onlyComputer: "還沒有其他已連結的裝置，請在 {host} 的終端機執行：",
    noneNearby: "身邊沒有已連結的裝置？在 {host} 的終端機執行：",
    validity: "代碼 15 分鐘內有效。",
    yourComputer: "你的電腦",
    yourAccount: "你的帳號",
    confirmTitle: "連結 {device}？",
    confirmBody: "它將能以 {account} 的身分，把請求送到 {computer} 上的 AI。只連結你帶在身邊的裝置。",
    cancel: "取消",
    linkBiometric: "以 Face ID 或 Touch ID 連結",
    linkOther: "連結其他裝置",
    confirmBiometric: "請用 Face ID 或 Touch ID 確認…",
    linkedTitle: "{device} 已連結",
    linkedBody: "它現在可以使用你的 AI 了。",
    onComputerTitle: "在 {computer} 上連結 {device}",
    noBiometricHere: "這個瀏覽器無法使用 Face ID 或 Touch ID，請在 {computer} 的終端機執行：",
    codeLabel: "新裝置上顯示的代碼",
    link: "連結",
    devices: "已連結的裝置",
    loading: "載入中…",
    thisDevice: "這個裝置",
    linkedBy: "由 {device} 連結",
    joined: "{date} 加入",
    notLinked: " · 未連結",
    remove: "移除",
    noBiometricYours: "這個瀏覽器無法使用 Face ID 或 Touch ID，請在你的電腦上執行：",
    done: "完成",
    removeThis: "移除這個裝置？之後要再連結一次才能使用你的 AI。",
    removeOther: "移除 {device}？它將不能再使用你的 AI。",
    removeBiometric: "以 Face ID 或 Touch ID 移除",
    newlyLinked: "它現在可以使用你的 AI。如果不是你本人操作，請立即移除。",
    noBiometricComputer: "這個瀏覽器無法使用 Face ID 或 Touch ID，請在電腦上執行：",
    itsMe: "是我",
  },
  "zh-CN": {
    qr: "用于关联这台设备的二维码",
    linkThis: "关联这台设备",
    linkIntro: "关联后即可在这台设备上使用 {host} 上的 AI agent。",
    expired: "代码已过期，请重新生成",
    continueBiometric: "使用 Face ID 或 Touch ID 继续",
    noBiometric: "不使用生物识别",
    scan: "用已关联的手机扫码，或在已关联的设备上打开问 Tallyo，选择“关联其他设备”并输入以下代码：",
    onlyComputer: "还没有其他已关联的设备，请在 {host} 的终端中运行：",
    noneNearby: "身边没有已关联的设备？在 {host} 的终端中运行：",
    validity: "代码 15 分钟内有效。",
    yourComputer: "你的电脑",
    yourAccount: "你的账号",
    confirmTitle: "关联 {device}？",
    confirmBody: "它将能以 {account} 的身份，向 {computer} 上的 AI 发送请求。只关联你随身携带的设备。",
    cancel: "取消",
    linkBiometric: "使用 Face ID 或 Touch ID 关联",
    linkOther: "关联其他设备",
    confirmBiometric: "请用 Face ID 或 Touch ID 确认…",
    linkedTitle: "{device} 已关联",
    linkedBody: "它现在可以使用你的 AI 了。",
    onComputerTitle: "在 {computer} 上关联 {device}",
    noBiometricHere: "这个浏览器无法使用 Face ID 或 Touch ID，请在 {computer} 的终端中运行：",
    codeLabel: "新设备上显示的代码",
    link: "关联",
    devices: "已关联的设备",
    loading: "加载中…",
    thisDevice: "这台设备",
    linkedBy: "由 {device} 关联",
    joined: "{date} 加入",
    notLinked: " · 未关联",
    remove: "移除",
    noBiometricYours: "这个浏览器无法使用 Face ID 或 Touch ID，请在你的电脑上运行：",
    done: "完成",
    removeThis: "移除这台设备？之后需要重新关联才能使用你的 AI。",
    removeOther: "移除 {device}？它将无法再使用你的 AI。",
    removeBiometric: "使用 Face ID 或 Touch ID 移除",
    newlyLinked: "它现在可以使用你的 AI。如果不是你本人操作，请立即移除。",
    noBiometricComputer: "这个浏览器无法使用 Face ID 或 Touch ID，请在电脑上运行：",
    itsMe: "是我",
  },
  en: {
    qr: "QR code for linking this device",
    linkThis: "Link this device",
    linkIntro: "Link to use the AI agent on {host} from this device.",
    expired: "The code expired. Generate a new one",
    continueBiometric: "Continue with Face ID or Touch ID",
    noBiometric: "Continue without biometrics",
    scan: "Scan with a phone that's already linked, or open Ask Tallyo on a linked device, choose “Link another device” and enter this code:",
    onlyComputer: "No other linked devices yet. Run this in the terminal on {host}:",
    noneNearby: "No linked device nearby? Run this in the terminal on {host}:",
    validity: "The code is valid for 15 minutes.",
    yourComputer: "your computer",
    yourAccount: "your account",
    confirmTitle: "Link {device}?",
    confirmBody: "It will be able to send requests to the AI on {computer} as {account}. Only link devices you keep with you.",
    cancel: "Cancel",
    linkBiometric: "Link with Face ID or Touch ID",
    linkOther: "Link another device",
    confirmBiometric: "Confirm with Face ID or Touch ID…",
    linkedTitle: "{device} is linked",
    linkedBody: "It can now use your AI.",
    onComputerTitle: "Link {device} on {computer}",
    noBiometricHere: "This browser can't use Face ID or Touch ID. Run this in the terminal on {computer}:",
    codeLabel: "Code shown on the new device",
    link: "Link",
    devices: "Linked devices",
    loading: "Loading…",
    thisDevice: "This device",
    linkedBy: "Linked by {device}",
    joined: "Added {date}",
    notLinked: " · Not linked",
    remove: "Remove",
    noBiometricYours: "This browser can't use Face ID or Touch ID. Run this on your computer:",
    done: "Done",
    removeThis: "Remove this device? You'll need to link it again to use your AI.",
    removeOther: "Remove {device}? It will no longer be able to use your AI.",
    removeBiometric: "Remove with Face ID or Touch ID",
    newlyLinked: "It can now use your AI. If this wasn't you, remove it right away.",
    noBiometricComputer: "This browser can't use Face ID or Touch ID. Run this on the computer:",
    itsMe: "It's me",
  },
});

const formatCode = (code: string) => code.replace(/^(.{4})(.{4})(.{2})$/, "$1-$2-$3");

function LinkQr({ value }: { readonly value: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { border: 2 });
    const cells = qr.data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])));
    return { size: qr.size, path: cells.join("") };
  }, [value]);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={m("qr")}
      shapeRendering="crispEdges"
      className="mx-auto size-40 rounded bg-white text-ink"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}

/** Until this browser is linked to the computer, the one thing it can do there. */
export function LinkCard() {
  const { link, startLink } = useChat();
  if (link.status !== "unlinked") return null;
  if (link.code === undefined) {
    return (
      <Panel title={m("linkThis")}>
        <p>{m("linkIntro", { host: link.hostName })}</p>
        {link.expired ? <p>{m("expired")}</p> : null}
        {link.error ? (
          <p role="alert" className="text-danger">
            {link.error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" onClick={() => void startLink()} disabled={link.busy} className={PRIMARY}>
            {link.busy ? <Spinner size={14} /> : null}
            {m("continueBiometric")}
          </button>
          {link.error ? (
            <button type="button" onClick={() => void startLink({ presence: false })} disabled={link.busy} className={SECONDARY}>
              {m("noBiometric")}
            </button>
          ) : null}
        </div>
      </Panel>
    );
  }
  return (
    <Panel title={m("linkThis")}>
      {link.onlyComputer ? null : (
        <>
          <p>{m("scan")}</p>
          {link.qr ? <LinkQr value={link.qr} /> : null}
          <p data-testid="link-code" className="text-center text-20 font-medium tracking-widest text-ink">
            {formatCode(link.code)}
          </p>
        </>
      )}
      <p>
        {link.onlyComputer
          ? m("onlyComputer", { host: link.hostName })
          : m("noneNearby", { host: link.hostName })}
      </p>
      {link.command ? <CommandBlock command={link.command} /> : null}
      <p className="text-12 text-mute-2">{m("validity")}</p>
    </Panel>
  );
}

export function LinkADevicePanel({ onClose }: { readonly onClose: () => void }) {
  const { state, check, confirm, reset } = useLinkDevice();
  const { agents } = useChat();
  const session = useSession();
  const [code, setCode] = useState("");
  const computer = agents[0]?.hostName ?? m("yourComputer");
  const account = session.status === "signed-in" ? session.user.email : m("yourAccount");
  const close = () => {
    reset();
    setCode("");
    onClose();
  };
  if (state.step === "confirm") {
    return (
      <Panel title={m("confirmTitle", { device: state.device.name })} onClose={close}>
        <p>{m("confirmBody", { account, computer })}</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={close} className={SECONDARY}>
            {m("cancel")}
          </button>
          <button type="button" onClick={() => void confirm()} className={PRIMARY}>
            {m("linkBiometric")}
          </button>
        </div>
      </Panel>
    );
  }
  if (state.step === "linking") {
    return (
      <Panel title={m("linkOther")}>
        <p className="flex items-center gap-2">
          <Spinner size={14} />
          {m("confirmBiometric")}
        </p>
      </Panel>
    );
  }
  if (state.step === "linked") {
    return (
      <Panel title={m("linkedTitle", { device: state.name })} onClose={close}>
        <p>{m("linkedBody")}</p>
      </Panel>
    );
  }
  if (state.step === "on-computer") {
    return (
      <Panel title={m("onComputerTitle", { computer, device: state.device.name })} onClose={close}>
        <p>{m("noBiometricHere", { computer })}</p>
        <CommandBlock command={state.command} />
      </Panel>
    );
  }
  return (
    <Panel title={m("linkOther")} onClose={close}>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void check(code);
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-12 text-mute-2">{m("codeLabel")}</span>
          <input
            name="link-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="K7M4-PX2Q-8R"
            className="w-full rounded-md border border-line-3 px-3 py-2 text-12.5 tracking-widest text-ink uppercase"
          />
        </label>
        {state.step === "error" ? (
          <p role="alert" className="text-danger">
            {state.message}
          </p>
        ) : null}
        <div className="flex justify-end">
          <button type="submit" disabled={code.trim() === "" || state.step === "checking"} className={PRIMARY}>
            {state.step === "checking" ? <Spinner size={14} /> : null}
            {m("link")}
          </button>
        </div>
      </form>
    </Panel>
  );
}

const shortDate = (at: string) => new Date(at).toLocaleDateString(intlLocale, { month: "short", day: "numeric" });

export function DevicesPanel({ onClose }: { readonly onClose: () => void }) {
  const { devices, removal, remove, reset } = useDevices();
  const { hosts } = useChat();
  const [confirming, setConfirming] = useState<string | undefined>(undefined);
  const reporting = hosts.filter((host) => host.devices !== undefined);
  const nameOf = (id: string | undefined) => devices?.find((device) => device.id === id)?.name;
  const close = () => {
    reset();
    onClose();
  };
  return (
    <Panel title={m("devices")} onClose={close}>
      {devices === undefined ? (
        <p className="flex items-center gap-2">
          <Spinner size={14} />
          {m("loading")}
        </p>
      ) : (
        <ul className="divide-y divide-line-2">
          {devices.map((device) => {
            const linkedHere = reporting.some((host) => host.devices!.includes(device.id));
            const from = nameOf(device.linkedBy);
            const busy = removal.step === "removing" && removal.id === device.id;
            return (
              <li key={device.id} className="flex flex-col gap-1.5 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-ink wrap-anywhere">
                      {device.name}
                      {device.current ? <span className="ml-1.5 text-12 text-faint">{m("thisDevice")}</span> : null}
                    </p>
                    <p className="text-12 text-mute-2">
                      {from ? m("linkedBy", { device: from }) : m("joined", { date: shortDate(device.createdAt) })}
                      {reporting.length > 0 && !linkedHere ? m("notLinked") : ""}
                    </p>
                  </div>
                  {confirming === device.id ? null : (
                    <button
                      type="button"
                      onClick={() => {
                        reset();
                        setConfirming(device.id);
                      }}
                      className={SECONDARY}
                    >
                      {m("remove")}
                    </button>
                  )}
                </div>
                {confirming !== device.id ? null : removal.step === "on-computer" && removal.id === device.id ? (
                  <>
                    <p>{m("noBiometricYours")}</p>
                    <CommandBlock command={removal.command} />
                    <div className="flex justify-end">
                      <button type="button" onClick={() => setConfirming(undefined)} className={SECONDARY}>
                        {m("done")}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      {device.current
                        ? m("removeThis")
                        : m("removeOther", { device: device.name })}
                    </p>
                    {removal.step === "error" && removal.id === device.id ? (
                      <p role="alert" className="text-danger">
                        {removal.message}
                      </p>
                    ) : null}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          reset();
                          setConfirming(undefined);
                        }}
                        className={SECONDARY}
                      >
                        {m("cancel")}
                      </button>
                      <button type="button" disabled={busy} onClick={() => void remove(device.id)} className={PRIMARY}>
                        {busy ? <Spinner size={14} /> : null}
                        {m("removeBiometric")}
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** A device someone just linked to this user's agents, so a stranger's link does not go unseen. */
export function LinkedNotices() {
  const { linked, removal, remove, dismiss } = useDevices();
  if (linked.length === 0) return null;
  return (
    <>
      {linked.map((device) => {
        const failed =
          (removal.step === "error" || removal.step === "on-computer") && removal.id === device.id ? removal : undefined;
        return (
          <Panel key={device.id} title={m("linkedTitle", { device: device.name })}>
            <p>{m("newlyLinked")}</p>
            {failed?.step === "error" ? (
              <p role="alert" className="text-danger">
                {failed.message}
              </p>
            ) : null}
            {failed?.step === "on-computer" ? (
              <>
                <p>{m("noBiometricComputer")}</p>
                <CommandBlock command={failed.command} />
              </>
            ) : null}
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={removal.step === "removing"}
                onClick={() =>
                  void remove(device.id).then((removed) => {
                    if (removed) dismiss(device.id);
                  })
                }
                className={`${PRIMARY} bg-danger enabled:hover:bg-danger-ink`}
              >
                {removal.step === "removing" ? <Spinner size={14} /> : null}
                {m("remove")}
              </button>
              <button type="button" onClick={() => dismiss(device.id)} className={SECONDARY}>
                {m("itsMe")}
              </button>
            </div>
          </Panel>
        );
      })}
    </>
  );
}
