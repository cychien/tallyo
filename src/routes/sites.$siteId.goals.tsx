import { useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";

import { describeMatcherText } from "../matcher-text.js";
import { Button, Card, ErrorText, Field, Input, Notice, Select } from "../ui.js";

export const Route = createFileRoute("/sites/$siteId/goals")({
  staticData: {
    description:
      "A site's goals: create one from an event name or a pageview path pattern, pin up to three to the overview, or delete one. Goals cannot be edited.",
  },
  component: Goals,
});

function Goals() {
  const { siteId } = Route.useParams();
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const pin = useActionMutation("pinGoals");
  const remove = useActionMutation("deleteGoal");
  const pinned = site.pinnedGoals;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
      <Card title={`目標（${goals.length}）`}>
        {goals.length === 0 ? (
          <p className="text-sm text-zinc-500">還沒有目標。目標是一個事件，或是符合路徑的頁面瀏覽；建立後，過去的資料也會一起計算。</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {goals.map((goal) => {
              const isPinned = pinned.includes(goal.id);
              return (
                <li key={goal.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900">{goal.name}</p>
                    <p className="truncate text-xs text-zinc-500">{describeMatcherText(goal.match)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      className="px-2 py-1 text-xs"
                      disabled={pin.isPending || (!isPinned && pinned.length >= 3)}
                      title={!isPinned && pinned.length >= 3 ? "總覽最多釘選三個目標" : undefined}
                      onClick={() => pin.mutate({ siteId, goalIds: isPinned ? pinned.filter((id) => id !== goal.id) : [...pinned, goal.id] })}
                    >
                      {isPinned ? "取消釘選" : "釘選到總覽"}
                    </Button>
                    <Button
                      tone="danger"
                      className="px-2 py-1 text-xs"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm(`刪除目標「${goal.name}」？用到它的已存報表會標示這個目標已刪除。`)) remove.mutate({ siteId, goalId: goal.id });
                      }}
                    >
                      刪除
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <ErrorText error={pin.error ?? remove.error} />
      </Card>
      <CreateGoal siteId={siteId} />
    </div>
  );
}

function CreateGoal({ siteId }: { readonly siteId: string }) {
  const [kind, setKind] = useState<"event" | "pageview">("event");
  const [name, setName] = useState("");
  const [event, setEvent] = useState("");
  const [path, setPath] = useState("/");
  const [property, setProperty] = useState("");
  const [value, setValue] = useState("");
  const events = useActionQuery("listEventNames", { siteId });
  const create = useActionMutation("createGoal");
  const listId = useId();
  const where = property.trim() && value.trim() ? [{ property: property.trim(), op: "is" as const, values: [value.trim()] }] : [];
  return (
    <Card title="新增目標">
      <form
        className="space-y-4"
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault();
          create.mutate(
            { siteId, name, match: kind === "event" ? { kind, event: event.trim(), where } : { kind, path: path.trim(), where } },
            {
              onSuccess: () => {
                setName("");
                setEvent("");
                setPath("/");
                setProperty("");
                setValue("");
              },
            },
          );
        }}
      >
        <Field label="名稱">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：完成註冊" required maxLength={80} />
        </Field>
        <Field label="類型">
          <Select value={kind} onChange={(e) => setKind(e.target.value as "event" | "pageview")}>
            <option value="event">事件</option>
            <option value="pageview">頁面瀏覽</option>
          </Select>
        </Field>
        {kind === "event" ? (
          <Field label="事件名稱" hint="網站用 tallyo.track() 送出的名稱。">
            <Input value={event} onChange={(e) => setEvent(e.target.value)} list={listId} placeholder="signup" required />
            <datalist id={listId}>
              {(events.data ?? []).filter((item) => item.name !== "$pageview").map((item) => (
                <option key={item.name} value={item.name} />
              ))}
            </datalist>
          </Field>
        ) : (
          <Field label="頁面路徑" hint="* 代表任意字元，例如 /pricing* 或 /blog/*/comments。">
            <Input value={path} onChange={(e) => setPath(e.target.value)} placeholder="/pricing*" required pattern="/.*" />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label="屬性（選填）">
            <Input value={property} onChange={(e) => setProperty(e.target.value)} placeholder="plan" />
          </Field>
          <Field label="等於">
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="pro" />
          </Field>
        </div>
        <Notice>目標建立後不能修改；要改的話刪除再建立。報表從原始事件即時計算，所以過去的資料也會算進去。</Notice>
        <ErrorText error={create.error} />
        <Button tone="primary" type="submit" disabled={create.isPending} className="w-full">
          建立目標
        </Button>
      </form>
    </Card>
  );
}
