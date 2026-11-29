import { chinese, intlLocale, messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": { today: "今天 {time}", yesterday: "昨天 {time}" },
  "zh-CN": { today: "今天 {time}", yesterday: "昨天 {time}" },
  en: { today: "Today {time}", yesterday: "Yesterday {time}" },
});

const clockFormat = new Intl.DateTimeFormat(intlLocale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFormat = new Intl.DateTimeFormat(intlLocale, { month: "long", day: "numeric" });
const yearDayFormat = new Intl.DateTimeFormat(intlLocale, { year: "numeric", month: "long", day: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat(intlLocale, { weekday: "long" });
const shortDayFormat = new Intl.DateTimeFormat(intlLocale, { month: "numeric", day: "numeric" });
const fullFormat = new Intl.DateTimeFormat(intlLocale, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** "10:41". */
export function clockTime(iso: string): string {
  return clockFormat.format(new Date(iso));
}

/** "今天 10:41", "昨天 21:09" or "11/2 12:40". */
export function seenAt(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = clockTime(iso);
  if (dayKey(date) === dayKey(now)) return m("today", { time });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(yesterday)) return m("yesterday", { time });
  return `${shortDayFormat.format(date)} ${time}`;
}

/** "11月20日 星期五" or "Friday, November 20", with the year when it is not this one. */
export function dayLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (date.getFullYear() === now.getFullYear() ? dayFormat : yearDayFormat).format(date);
  return chinese ? `${day} ${weekdayFormat.format(date)}` : `${weekdayFormat.format(date)}, ${day}`;
}

/** The local day an instant falls on, to group a timeline by. */
export function localDayOf(iso: string): string {
  return dayKey(new Date(iso));
}

/** "2026/10/28 21:14". */
export function fullDateTime(iso: string): string {
  return fullFormat.format(new Date(iso));
}
