import { useEffect, useState } from "react";

const MOBILE_MEDIA_QUERY = "(pointer: coarse), (hover: none) and (any-pointer: coarse)";
const MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile/i;

type NavigatorWithUAData = Navigator & {
  userAgentData?: { mobile?: boolean };
};

function checkIsMobile(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as NavigatorWithUAData;
  const isPhoneSizedTouch =
    nav.maxTouchPoints > 0 && Math.max(window.screen.width, window.screen.height) <= 1024;

  return (
    window.matchMedia(MOBILE_MEDIA_QUERY).matches ||
    nav.userAgentData?.mobile === true ||
    MOBILE_UA_RE.test(nav.userAgent) ||
    isPhoneSizedTouch
  );
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(checkIsMobile);

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
    const onChange = () => setIsMobile(checkIsMobile());

    mql.addEventListener("change", onChange);
    window.addEventListener("resize", onChange);
    return () => {
      mql.removeEventListener("change", onChange);
      window.removeEventListener("resize", onChange);
    };
  }, []);

  return isMobile;
}