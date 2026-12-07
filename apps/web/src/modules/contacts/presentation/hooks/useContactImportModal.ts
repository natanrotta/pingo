import { useSyncExternalStore } from "react";

/** Whether the import modal is open: one modal, opened from the contacts
 *  page or from the widget over any page. */
let isOpen = false;
const listeners = new Set<() => void>();

const setOpen = (next: boolean) => {
  if (isOpen === next) return;
  isOpen = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const openContactImportModal = () => setOpen(true);
export const closeContactImportModal = () => setOpen(false);

export function useContactImportModal() {
  const open = useSyncExternalStore(subscribe, () => isOpen);
  return {
    isOpen: open,
    open: openContactImportModal,
    close: closeContactImportModal,
  };
}
