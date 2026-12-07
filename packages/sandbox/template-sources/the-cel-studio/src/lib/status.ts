/** Whether the studio is open at `date` in its own time zone. Pure and testable. */
export function isStudioOpen(date: Date, timeZone: string, open: number, close: number): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "numeric",
    weekday: "short",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const weekend = weekday === "Sat" || weekday === "Sun";
  return !weekend && hour >= open && hour < close;
}
