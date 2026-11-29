import { messages } from "../../i18n/index.js";

const m = messages({ "zh-TW": { loading: "正在載入" }, "zh-CN": { loading: "正在加载" }, en: { loading: "Loading" } });

/** The demo's loading ring (website Hero), alone, for a preview whose data is on its way. */
export function PreviewLoading({ dark = false }: { readonly dark?: boolean }) {
  return <i role="status" aria-label={m("loading")} className={`block size-4 animate-spin rounded-full border-2 ${dark ? "border-[#2c3a33]" : "border-[#d5e5dc]"} border-t-brand [animation-duration:800ms]`} />;
}
