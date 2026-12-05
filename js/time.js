// うみくる：日付と時刻（日本時間）。今日から何日目・○時の切り出し
// 読まれるところ：app.js と js/ の部品
import { TZ } from "./sources.js?v=202612051539";

// 日本時間に直す部品（作るのが重いので1回だけ）
const TOKYO = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
export function tokyoParts(d = new Date()) {
  const p = Object.fromEntries(TOKYO.formatToParts(d).map(x => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
// a の日から b の日まで何日（"2026-11-09" の形どうし）
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
export const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
export function dayLabel(i) {
  const ymd = addDays(tokyoParts().ymd, i);
  const [y, m, d] = ymd.split("-").map(Number);
  const w = WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const head = i === 0 ? "今日" : i === 1 ? "明日" : `${m}/${d}`;
  return { ymd, text: `${head}（${w}）`, short: `${m}月${d}日（${w}）` };
}
export const hm = t => { const [h, m] = t.trim().split(":").map(Number); return h + m / 60; };
// 時間（6.995）を "7:00" に。分に丸めてから時と分に分ける（59.7分を「60分」にしない）
export const hmText = x => { const t = Math.round(x * 60), h = Math.floor(t / 60), m = t - h * 60; return `${h}:${String(m).padStart(2, "0")}`; };

export const sliceDay = (arr, day) => arr ? arr.slice(day * 24, day * 24 + 25) : [];
export const hourlyPoints = (arr, day) => sliceDay(arr, day).map((y, x) => ({ x, y: y ?? null }));
