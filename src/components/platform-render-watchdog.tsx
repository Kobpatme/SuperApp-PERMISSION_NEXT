"use client";

import { useEffect, useState } from "react";
import styles from "./platform-render-watchdog.module.css";

const WATCHDOG_TIMEOUT_MS = 45_000;

export function PlatformRenderWatchdog() {
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    if (!window.location.pathname.startsWith("/work")) return;
    const timer = window.setTimeout(() => {
      const main = document.querySelector("main");
      if (main?.querySelector(".loading-workspace,[aria-busy='true']") || !main?.textContent?.trim()) setStalled(true);
    }, WATCHDOG_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!stalled) return null;
  const next = `${window.location.pathname}${window.location.search}`;
  return <section className={styles.watchdog} role="alert" aria-live="assertive">
    <p>หน้านี้ใช้เวลาโหลดนานกว่าปกติ และอาจแสดงผลไม่ครบ</p>
    <button type="button" onClick={() => window.location.reload()}>ลองใหม่</button>
    <a href={`/login?next=${encodeURIComponent(next)}`}>ไปหน้าเข้าสู่ระบบ</a>
  </section>;
}

export const platformRenderWatchdogTimeout = WATCHDOG_TIMEOUT_MS;
