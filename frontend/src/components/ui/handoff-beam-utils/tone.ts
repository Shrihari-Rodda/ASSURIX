import { useEffect, useState } from "react";
import type { BjorkTone } from "./palette";

export function useBjorkTone(explicit?: BjorkTone): BjorkTone {
  const [detected, setDetected] = useState<BjorkTone>(() => {
    if (typeof document === "undefined") return "light";
    return document.documentElement.classList.contains("dark") ? "dark" : "light";
  });

  useEffect(() => {
    if (explicit || typeof document === "undefined") return;
    const root = document.documentElement;
    const update = () => setDetected(root.classList.contains("dark") ? "dark" : "light");
    update();
    const obs = new MutationObserver(update);
    obs.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, [explicit]);

  return explicit ?? detected;
}
