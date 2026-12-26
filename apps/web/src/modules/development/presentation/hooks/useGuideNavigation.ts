import { useState, useRef, useEffect, useCallback } from "react";
import { useBreakpointValue } from "@chakra-ui/react";

export function useGuideNavigation(pathname: string) {
  const desktop = useBreakpointValue({ base: false, lg: true }, { ssr: false });
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setOpen(false);
    if (main.current) main.current.scrollTop = 0;
  }, [pathname, desktop]);
  useEffect(() => {
    function search(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.defaultPrevented
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          "input,textarea,select,[contenteditable],[role=dialog],[role=menu]",
        )
      )
        return;
      if (document.querySelector("[data-scope=dialog][data-state=open]"))
        return;
      event.preventDefault();
      if (desktop) input.current?.select();
      else setOpen(true);
    }
    window.addEventListener("keydown", search);
    return () => window.removeEventListener("keydown", search);
  }, [desktop]);

  const onSelect = useCallback(() => {
    setOpen(false);
    if (desktop) main.current?.focus();
  }, [desktop]);
  return { desktop, open, setOpen, input, main, onSelect };
}
