/**
 * Stage color name → classes. Written out in full so Tailwind finds them.
 * Mirrors STAGE_COLORS in backend/src/campaigns/campaigns.schemas.ts.
 */
const COLORS: Record<string, { badge: string; dot: string; column: string }> = {
  slate: { badge: "bg-slate-100 text-slate-800 ring-slate-300", dot: "bg-slate-500", column: "border-t-slate-400" },
  gray: { badge: "bg-gray-100 text-gray-800 ring-gray-300", dot: "bg-gray-500", column: "border-t-gray-400" },
  red: { badge: "bg-red-100 text-red-800 ring-red-300", dot: "bg-red-500", column: "border-t-red-500" },
  orange: { badge: "bg-orange-100 text-orange-800 ring-orange-300", dot: "bg-orange-500", column: "border-t-orange-500" },
  amber: { badge: "bg-amber-100 text-amber-900 ring-amber-300", dot: "bg-amber-500", column: "border-t-amber-500" },
  yellow: { badge: "bg-yellow-100 text-yellow-900 ring-yellow-300", dot: "bg-yellow-500", column: "border-t-yellow-500" },
  lime: { badge: "bg-lime-100 text-lime-900 ring-lime-300", dot: "bg-lime-500", column: "border-t-lime-500" },
  green: { badge: "bg-green-100 text-green-800 ring-green-300", dot: "bg-green-500", column: "border-t-green-500" },
  emerald: { badge: "bg-emerald-100 text-emerald-800 ring-emerald-300", dot: "bg-emerald-500", column: "border-t-emerald-500" },
  teal: { badge: "bg-teal-100 text-teal-800 ring-teal-300", dot: "bg-teal-500", column: "border-t-teal-500" },
  cyan: { badge: "bg-cyan-100 text-cyan-800 ring-cyan-300", dot: "bg-cyan-500", column: "border-t-cyan-500" },
  sky: { badge: "bg-sky-100 text-sky-800 ring-sky-300", dot: "bg-sky-500", column: "border-t-sky-500" },
  blue: { badge: "bg-blue-100 text-blue-800 ring-blue-300", dot: "bg-blue-500", column: "border-t-blue-500" },
  indigo: { badge: "bg-indigo-100 text-indigo-800 ring-indigo-300", dot: "bg-indigo-500", column: "border-t-indigo-500" },
  violet: { badge: "bg-violet-100 text-violet-800 ring-violet-300", dot: "bg-violet-500", column: "border-t-violet-500" },
  purple: { badge: "bg-purple-100 text-purple-800 ring-purple-300", dot: "bg-purple-500", column: "border-t-purple-500" },
  fuchsia: { badge: "bg-fuchsia-100 text-fuchsia-800 ring-fuchsia-300", dot: "bg-fuchsia-500", column: "border-t-fuchsia-500" },
  pink: { badge: "bg-pink-100 text-pink-800 ring-pink-300", dot: "bg-pink-500", column: "border-t-pink-500" },
  rose: { badge: "bg-rose-100 text-rose-800 ring-rose-300", dot: "bg-rose-500", column: "border-t-rose-500" },
};

export const STAGE_COLOR_NAMES = Object.keys(COLORS);

export function stageColor(name: string) {
  return COLORS[name] ?? COLORS.slate;
}
