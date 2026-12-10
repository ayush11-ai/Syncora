import { useEffect, useState } from "react";

const COARSE_POINTER_QUERY = "(hover: none) and (pointer: coarse)";
const MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile/i;

function checkIsMobile(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia(COARSE_POINTER_QUERY).matches ||
    MOBILE_UA_RE.test(navigator.userAgent)
  );
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(checkIsMobile);

  useEffect(() => {
    const mql = window.matchMedia(COARSE_POINTER_QUERY);
    const onChange = () => setIsMobile(checkIsMobile());

    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}