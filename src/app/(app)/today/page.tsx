import { redirect } from "next/navigation";

/**
 * „Heute“ gibt es nicht mehr als Tab: Startseite ist „Training“. Alte Links, Lesezeichen und
 * installierte Web-Apps mit /today landen dort. Die Weiterleitung in next.config.ts greift vorher
 * und behält Parameter (z. B. ?welcome=1); diese Seite fängt nur ab, was dort nicht ankommt.
 */
export default function TodayPage() {
  redirect("/training");
}
