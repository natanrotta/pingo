import { useEffect, useRef, useState } from "react";

export function useGuideGroup(
  active: string,
  current: boolean,
  searching: boolean,
) {
  const [expanded, setExpanded] = useState(current);
  const selected = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (current) setExpanded(true);
  }, [active, current]);
  useEffect(() => {
    if (expanded && !searching)
      selected.current?.scrollIntoView?.({ block: "nearest" });
  }, [active, expanded, searching]);
  return { expanded, setExpanded, selected };
}
