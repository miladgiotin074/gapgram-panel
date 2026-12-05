const numberFormat = new Intl.NumberFormat("fa-IR");
const dateFormat = new Intl.DateTimeFormat("fa-IR", {
  timeZone: "Asia/Tehran",
  month: "short",
  day: "numeric",
});
const dateTimeFormat = new Intl.DateTimeFormat("fa-IR", {
  timeZone: "Asia/Tehran",
  dateStyle: "medium",
  timeStyle: "short",
});

export function fmt(value: number) {
  return numberFormat.format(value);
}

export function dayLabel(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return dateFormat.format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function dayNum(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("fa-IR", { day: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day))
  );
}

export function when(iso: string) {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "—";
  const seconds = Math.max(0, Date.now() - then) / 1000;
  if (seconds < 60) return "همین حالا";
  if (seconds < 3600) return `${fmt(Math.floor(seconds / 60))} دقیقه پیش`;
  if (seconds < 86_400) return `${fmt(Math.floor(seconds / 3600))} ساعت پیش`;
  return dateTimeFormat.format(new Date(then));
}
