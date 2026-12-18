import { useLayoutEffect, useRef, useState } from "react";

// An outstanding continuation belongs to one filter, campaign and navigation.
// Even A -> B -> A must not revive the first A request.
export function useRecipientPage(key: string) {
  const [page, setPage] = useState(0);
  const revision = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    setPage(0);
    return () => {
      revision.current = null;
    };
  }, [key]);

  function previous(current: number) {
    revision.current = null;
    setPage(Math.max(0, current - 1));
  }

  async function next(
    current: number,
    fetchMore?: () => Promise<{ isError: boolean }>,
  ) {
    const request = Symbol();
    revision.current = request;
    if (fetchMore && (await fetchMore()).isError) return;
    if (request === revision.current) setPage(current + 1);
  }
  return { page, previous, next };
}
