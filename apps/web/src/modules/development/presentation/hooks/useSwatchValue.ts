import { useEffect, useRef, useState } from "react";
import { useColorMode } from "@/components/ui/color-mode";

export function useSwatchValue(token: string, compact: boolean) {
  const { colorMode } = useColorMode();
  const swatch = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");
  useEffect(() => {
    if (compact) return;
    // next-themes updates the root class in a passive effect.
    const frame = requestAnimationFrame(() => {
      if (!swatch.current) return;
      const color = getComputedStyle(swatch.current).backgroundColor;
      const rgb = color.match(/^rgb\((.+)\)$/);
      setValue(
        rgb
          ? "#" +
              rgb[1]
                .split(",")
                .map((v) => Number(v).toString(16).padStart(2, "0"))
                .join("")
                .toUpperCase()
          : color,
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [compact, token, colorMode]);
  return { swatch, value };
}
