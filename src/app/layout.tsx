import "@/styles/tokens.css";
import "@/app/globals.css";
import "@/styles/shell.css";
import "@/styles/components.css";
import "@/styles/ui.css";
import "@/styles/notifications.css";
import "@/styles/work.css";
import "@/styles/auth.css";
import "@/styles/motion.css";
import type { Metadata } from "next";
import { appFontClassName } from "@/app/fonts";
import { LoginTransitionArrival } from "@/components/auth/login-transition";
import { loginTransitionBootstrap } from "@/components/auth/login-transition-bootstrap";
import { PlatformRenderWatchdog } from "@/components/platform-render-watchdog";

export const metadata: Metadata = {
  title: { default: "Permission Next", template: "%s | Permission Next" },
  description: "พื้นที่ทำงานร่วมกันสำหรับทีมของคุณ",
  robots: { index: false, follow: false },
};

const themeScript = `(function(){try{var k=['permission-next','work'+'space','theme'].join('-'),t=localStorage.getItem(k);if(t!=='dark'&&t!=='light')t='light';document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th" className={appFontClassName} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /><script dangerouslySetInnerHTML={{__html:loginTransitionBootstrap}}/></head><body><LoginTransitionArrival/><PlatformRenderWatchdog/>{children}</body></html>;
}
