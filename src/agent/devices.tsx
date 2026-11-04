import { useChat, useDevices, useLinkDevice, useSession } from "@parlor/client/react";
import { useMemo, useState } from "react";
import { encode } from "uqr";

import { PRIMARY, SECONDARY } from "./chat-items.js";
import { Spinner } from "./icons.js";
import { CommandBlock, Panel } from "./panel.js";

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
      aria-label="用來連結這個裝置的 QR code"
      shapeRendering="crispEdges"
      className="mx-auto size-40 rounded bg-white text-zinc-900"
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
      <Panel title="連結這個裝置">
        <p>要在這個瀏覽器使用 {link.hostName} 上的 AI，需要先連結一次，就像在新裝置登入通訊軟體一樣。</p>
        {link.expired ? <p>代碼已過期，請重新產生。</p> : null}
        {link.error ? (
          <p role="alert" className="text-red-600">
            {link.error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" onClick={() => void startLink()} disabled={link.busy} className={PRIMARY}>
            {link.busy ? <Spinner size={14} /> : null}以 Face ID 或 Touch ID 繼續
          </button>
          {link.error ? (
            <button type="button" onClick={() => void startLink({ presence: false })} disabled={link.busy} className={SECONDARY}>
              不使用生物辨識
            </button>
          ) : null}
        </div>
        <p className="text-xs text-zinc-500">訊息和資料都留在 Tallyo，連結只讓這個裝置能把請求送到你電腦上的 AI。</p>
      </Panel>
    );
  }
  return (
    <Panel title="連結這個裝置">
      {link.onlyComputer ? null : (
        <>
          <p>用已經連結的手機掃描，或在已連結的裝置打開 AI 助理，選「連結其他裝置」並輸入這組代碼：</p>
          {link.qr ? <LinkQr value={link.qr} /> : null}
          <p data-testid="link-code" className="text-center font-mono text-xl font-semibold tracking-widest text-zinc-900">
            {formatCode(link.code)}
          </p>
        </>
      )}
      <p>
        {link.onlyComputer
          ? `還沒有其他已連結的裝置，請在 ${link.hostName} 的終端機執行：`
          : `身邊沒有已連結的裝置？在 ${link.hostName} 的終端機執行：`}
      </p>
      {link.command ? <CommandBlock command={link.command} /> : null}
      <p className="text-xs text-zinc-500">代碼 15 分鐘內有效。</p>
    </Panel>
  );
}

export function LinkADevicePanel({ onClose }: { readonly onClose: () => void }) {
  const { state, check, confirm, reset } = useLinkDevice();
  const { agents } = useChat();
  const session = useSession();
  const [code, setCode] = useState("");
  const computer = agents[0]?.hostName ?? "你的電腦";
  const account = session.status === "signed-in" ? session.user.email : "你的帳號";
  const close = () => {
    reset();
    setCode("");
    onClose();
  };
  if (state.step === "confirm") {
    return (
      <Panel title={`連結 ${state.device.name}？`} onClose={close}>
        <p>
          它將能以 {account} 的身分，把請求送到 {computer} 上的 AI。只連結你帶在身邊的裝置。
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={close} className={SECONDARY}>
            取消
          </button>
          <button type="button" onClick={() => void confirm()} className={PRIMARY}>
            以 Face ID 或 Touch ID 連結
          </button>
        </div>
      </Panel>
    );
  }
  if (state.step === "linking") {
    return (
      <Panel title="連結其他裝置">
        <p className="flex items-center gap-2">
          <Spinner size={14} />
          請用 Face ID 或 Touch ID 確認…
        </p>
      </Panel>
    );
  }
  if (state.step === "linked") {
    return (
      <Panel title={`${state.name} 已連結`} onClose={close}>
        <p>它現在可以使用你的 AI 了。</p>
      </Panel>
    );
  }
  if (state.step === "on-computer") {
    return (
      <Panel title={`在 ${computer} 上連結 ${state.device.name}`} onClose={close}>
        <p>這個瀏覽器無法使用 Face ID 或 Touch ID，請在 {computer} 的終端機執行：</p>
        <CommandBlock command={state.command} />
      </Panel>
    );
  }
  return (
    <Panel title="連結其他裝置" onClose={close}>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void check(code);
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">新裝置上顯示的代碼</span>
          <input
            name="link-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="K7M4-PX2Q-8R"
            className="w-full rounded-md border border-zinc-300 px-3 py-2 font-mono text-sm tracking-widest text-zinc-900 uppercase"
          />
        </label>
        {state.step === "error" ? (
          <p role="alert" className="text-red-600">
            {state.message}
          </p>
        ) : null}
        <div className="flex justify-end">
          <button type="submit" disabled={code.trim() === "" || state.step === "checking"} className={PRIMARY}>
            {state.step === "checking" ? <Spinner size={14} /> : null}
            連結
          </button>
        </div>
      </form>
    </Panel>
  );
}

const shortDate = (at: string) => new Date(at).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" });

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
    <Panel title="已連結的裝置" onClose={close}>
      {devices === undefined ? (
        <p className="flex items-center gap-2">
          <Spinner size={14} />
          載入中…
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {devices.map((device) => {
            const linkedHere = reporting.some((host) => host.devices!.includes(device.id));
            const from = nameOf(device.linkedBy);
            const busy = removal.step === "removing" && removal.id === device.id;
            return (
              <li key={device.id} className="flex flex-col gap-1.5 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-zinc-900 wrap-anywhere">
                      {device.name}
                      {device.current ? <span className="ml-1.5 text-xs text-zinc-400">這個裝置</span> : null}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {from ? `由 ${from} 連結` : `${shortDate(device.createdAt)} 加入`}
                      {reporting.length > 0 && !linkedHere ? " · 未連結" : ""}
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
                      移除
                    </button>
                  )}
                </div>
                {confirming !== device.id ? null : removal.step === "on-computer" && removal.id === device.id ? (
                  <>
                    <p>這個瀏覽器無法使用 Face ID 或 Touch ID，請在你的電腦上執行：</p>
                    <CommandBlock command={removal.command} />
                    <div className="flex justify-end">
                      <button type="button" onClick={() => setConfirming(undefined)} className={SECONDARY}>
                        完成
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      {device.current
                        ? "移除這個裝置？之後要再連結一次才能使用你的 AI。"
                        : `移除 ${device.name}？它將不能再使用你的 AI。`}
                    </p>
                    {removal.step === "error" && removal.id === device.id ? (
                      <p role="alert" className="text-red-600">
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
                        取消
                      </button>
                      <button type="button" disabled={busy} onClick={() => void remove(device.id)} className={PRIMARY}>
                        {busy ? <Spinner size={14} /> : null}
                        以 Face ID 或 Touch ID 移除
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
          <Panel key={device.id} title={`${device.name} 已連結`}>
            <p>它現在可以使用你的 AI。如果不是你本人操作，請立即移除。</p>
            {failed?.step === "error" ? (
              <p role="alert" className="text-red-600">
                {failed.message}
              </p>
            ) : null}
            {failed?.step === "on-computer" ? (
              <>
                <p>這個瀏覽器無法使用 Face ID 或 Touch ID，請在電腦上執行：</p>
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
                className={`${PRIMARY} bg-red-600 enabled:hover:bg-red-700`}
              >
                {removal.step === "removing" ? <Spinner size={14} /> : null}
                移除
              </button>
              <button type="button" onClick={() => dismiss(device.id)} className={SECONDARY}>
                是我
              </button>
            </div>
          </Panel>
        );
      })}
    </>
  );
}
