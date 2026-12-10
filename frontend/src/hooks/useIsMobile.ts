import { useEffect, useState } from "react";

const COARSE_POINTER_QUERY = "(pointer: coarse)";
const MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile/i;

type NavigatorWithUAData = Navigator & {
  userAgentData?: { mobile?: boolean };
};

function checkIsMobile(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as NavigatorWithUAData;
  const isSmallTouchScreen =
    nav.maxTouchPoints > 0 && Math.min(window.screen.width, window.screen.height) <= 600;

  return (
    window.matchMedia(COARSE_POINTER_QUERY).matches ||
    nav.userAgentData?.mobile === true ||
    MOBILE_UA_RE.test(nav.userAgent) ||
    isSmallTouchScreen
  );
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(checkIsMobile);

  useEffect(() => {
    const mql = window.matchMedia(COARSE_POINTER_QUERY);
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