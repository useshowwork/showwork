/** Local calendar dates: avoid UTC conversions and fixed 24-hour DST arithmetic. */
export type CalendarPeriod = "day" | "week" | "month";
export function calendarWeek(anchor: Date): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - anchor.getDay());
  return Array.from({ length: 7 }, (_, index) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + index));
}
export function moveCalendarPeriod(anchor: Date, period: CalendarPeriod, delta: number): Date {
  return period === "month"
    ? new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1)
    : new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + delta * (period === "week" ? 7 : 1));
}

export function calendarOpeningDate(date: string | null, today = new Date()): Date {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return today;
  const focus = new Date(`${date}T12:00:00`);
  return focus.getDate() === Number(date.slice(-2)) ? focus : today;
}

export function calendarMonthFocus(month: Date, today = new Date()): Date {
  return month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth()
    ? today : month;
}
