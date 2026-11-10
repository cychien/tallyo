import { CODE } from "../../../components/ui/feedback.js";

export const EVENTS_SNIPPET = `tallyo.track("signup", { plan: "pro" });
tallyo.revenue({ orderId: "A-1001", amount: 1990, currency: "TWD" });
tallyo.identify("user_42"); // 登入後`;

export function EventsSnippet() {
  const call = (name: string) => <span className={CODE.tag}>{name}</span>;
  const value = (text: string) => <span className={CODE.attr}>{text}</span>;
  return (
    <>
      tallyo.{call("track")}({value('"signup"')}, {"{"} plan: {value('"pro"')} {"}"});{"\n"}
      tallyo.{call("revenue")}({"{"} orderId: {value('"A-1001"')}, amount: {value("1990")}, currency: {value('"TWD"')} {"}"});{"\n"}
      tallyo.{call("identify")}({value('"user_42"')}); <span className={CODE.comment}>// 登入後</span>
    </>
  );
}
