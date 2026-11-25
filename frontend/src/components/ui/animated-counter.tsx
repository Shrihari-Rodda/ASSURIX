import { useEffect, useState } from "react";
import { useSpring, useTransform, motion } from "framer-motion";

export function AnimatedNumber({
  value,
  duration = 0.8,
}: {
  value: number | string;
  duration?: number;
}) {
  const numericValue =
    typeof value === "number" ? value : parseFloat(String(value).replace(/[^0-9.]/g, ""));
  const isNaNValue = isNaN(numericValue);

  const spring = useSpring(0, {
    stiffness: 90,
    damping: 18,
    mass: 0.6,
  });

  const display = useTransform(spring, (current) => {
    if (Number.isInteger(numericValue)) {
      return Math.round(current).toLocaleString();
    }
    return current.toFixed(1);
  });

  const [renderedText, setRenderedText] = useState(isNaNValue ? String(value) : "0");

  useEffect(() => {
    if (isNaNValue) {
      setRenderedText(String(value));
      return;
    }
    spring.set(numericValue);
    const unsubscribe = display.on("change", (v) => setRenderedText(v));
    return () => unsubscribe();
  }, [numericValue, spring, display, isNaNValue, value]);

  if (isNaNValue) {
    return <span>{value}</span>;
  }

  return <motion.span>{renderedText}</motion.span>;
}
