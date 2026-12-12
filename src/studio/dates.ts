import { boot } from "./bootstrap";

/** Dates follow the WordPress user's language, like the labels around them. */
export function formatDate(date: string | number | Date, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  return new Intl.DateTimeFormat(boot().locale || undefined, options).format(new Date(date));
}

export const formatDateTime = (date: string | number | Date): string => formatDate(date, { dateStyle: "medium", timeStyle: "short" });
