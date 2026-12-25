import { useEffect } from "react";
import i18n from "@/shared/i18n";

/** Marks the history entry the guard adds: a copy of the page's own, so the
 *  first Back stays here and can ask. */
const COPY = "unsavedCopy";
/** How many forms of the page have something to lose. */
let unsavedForms = 0;
/** The page sits on the copy. */
let isOnCopy = false;

const isCopy = () =>
  (window.history.state as Record<string, unknown> | null)?.[COPY] === true;
const pushCopy = () => {
  if (!isCopy())
    window.history.pushState(
      { ...(window.history.state as object | null), [COPY]: true },
      "",
      window.location.href,
    );
  isOnCopy = true;
};

/** Asks when something unsaved would be lost; `true` is free to go. For what
 *  leaves the page without a link (a menu that navigates, signing out). */
export const confirmLeaving = () =>
  unsavedForms === 0 || window.confirm(i18n.t("common:unsavedChanges"));

type LeavePrompt = (proceed: () => void) => void;
let askInApp: LeavePrompt | undefined;
let interceptHistory: ((event: PopStateEvent) => void) | undefined;

/** Register before BrowserRouter so the editor stays mounted while the user decides. */
export function guardHistoryNavigation(event: PopStateEvent) {
  interceptHistory?.(event);
}

/** For button/menu navigation, including the settings sidebar. */
export function requestLeave(proceed: () => void) {
  if (askInApp) askInApp(proceed);
  else if (confirmLeaving()) proceed();
}

/** Asks before unsaved changes are lost: closing the tab, a link of the app,
 *  the browser's Back. */
export function useUnsavedChangesGuard(isDirty: boolean, prompt?: LeavePrompt) {
  useEffect(() => {
    if (!isDirty || !prompt) return;
    askInApp = prompt;
    return () => {
      if (askInApp === prompt) askInApp = undefined;
    };
  }, [isDirty, prompt]);

  // Block browser close / tab close
  useEffect(() => {
    if (!isDirty) return;
    unsavedForms += 1;

    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };

    window.addEventListener("beforeunload", handler);
    return () => {
      unsavedForms -= 1;
      window.removeEventListener("beforeunload", handler);
    };
  }, [isDirty]);

  // Block the links of the app: the way back in the header, the rail
  useEffect(() => {
    if (!isDirty) return;

    let replaying = false;
    const handler = (event: MouseEvent) => {
      if (replaying) return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      // Another tab leaves this one where it is.
      if (
        !link ||
        link.target === "_blank" ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return;
      if (!prompt && confirmLeaving()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      prompt?.(() => {
        replaying = true;
        try {
          link.click();
        } finally {
          replaying = false;
        }
      });
    };

    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, [isDirty, prompt]);

  // A modal is asynchronous. Restore the current history entry before asking,
  // then replay the requested Back/Forward only if the user accepts.
  useEffect(() => {
    if (!isDirty || !prompt) return;
    const index = window.history.state?.idx;
    if (typeof index !== "number") return;
    let restoring = false;
    const onPop = (event: PopStateEvent) => {
      const target = event.state?.idx;
      if (typeof target !== "number") return;
      event.stopImmediatePropagation();
      if (restoring) {
        restoring = false;
        return;
      }
      const delta = target - index;
      if (!delta) return;
      restoring = true;
      window.history.go(-delta);
      prompt(() => {
        interceptHistory = undefined;
        window.history.go(delta);
      });
    };
    interceptHistory = onPop;
    return () => {
      if (interceptHistory === onPop) interceptHistory = undefined;
    };
  }, [isDirty, prompt]);

  // Block the browser's Back
  useEffect(() => {
    if (!prompt) isOnCopy = isCopy();
  }, [prompt]);
  useEffect(() => {
    if (isDirty && !prompt) pushCopy();
  }, [isDirty, prompt]);
  useEffect(() => {
    if (prompt) return;
    const handlePopState = (event: PopStateEvent) => {
      if (!isOnCopy) return;
      // One form answers for all of the page.
      event.stopImmediatePropagation();
      isOnCopy = false;
      if (confirmLeaving()) window.history.back();
      else pushCopy();
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [prompt]);
}
