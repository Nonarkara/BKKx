"use client";

import { useLocale } from "../../i18n/LocaleContext";

/** The register writes D/M/YYYY in the common era. Say it as a date. */
function readable(date: string, locale: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date.trim());
  if (!m) return null;
  const at = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  if (at.getUTCMonth() !== Number(m[2]) - 1) return null;
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(at);
}

/** Is this monument protected? The first thing a reader needs after its name. */
export function ProtectionVerdict({
  registered,
  gazetteDate,
}: {
  registered: boolean;
  gazetteDate?: string;
}) {
  const { locale } = useLocale();
  const th = locale === "th";
  if (!registered) {
    return th ? (
      <span lang="th">ยังไม่ได้รับความคุ้มครอง รอพิจารณาขึ้นทะเบียน</span>
    ) : (
      <>Not protected yet. Awaiting registration.</>
    );
  }
  const since = gazetteDate ? readable(gazetteDate, locale) : null;
  return th ? (
    <span lang="th">ขึ้นทะเบียนแล้ว ได้รับความคุ้มครองตามกฎหมาย{since ? ` ประกาศเมื่อ ${since}` : ""}</span>
  ) : (
    <>Protected by law{since ? `, gazetted ${since}` : ""}.</>
  );
}
