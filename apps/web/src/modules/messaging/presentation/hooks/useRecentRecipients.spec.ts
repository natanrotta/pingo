import { afterEach, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { act } from "react";
import { STORAGE_KEYS } from "@/shared/constants/storageKeys";
import { useRecentRecipients } from "./useRecentRecipients";

const KEY = STORAGE_KEYS.sandboxRecentRecipients;

afterEach(()=>localStorage.removeItem(KEY))
it("ignores old persisted numbers and drops the list when the form closes",()=>{
 localStorage.setItem(KEY,'["5511999999999"]')
 const hook=renderHook(useRecentRecipients)
 expect(hook.result.current.recents).toEqual([])
 act(()=>hook.result.current.addRecipient("11 2222-3333"))
 expect(hook.result.current.recents).toEqual(["1122223333"])
 expect(localStorage.getItem(KEY)).toBe('["5511999999999"]')
 expect(sessionStorage.getItem(KEY)).toBeNull()
 hook.unmount()
 expect(renderHook(useRecentRecipients).result.current.recents).toEqual([])
})
it("normalizes, caps, deduplicates and removes by digits",()=>{
 const {result}=renderHook(useRecentRecipients)
 act(()=>{for(const phone of ["100","200","300","400","500","600","2-00","abc"])result.current.addRecipient(phone)})
 expect(result.current.recents).toEqual(["200","600","500","400","300"])
 act(()=>result.current.removeRecipient("2-00"))
 expect(result.current.recents).toEqual(["600","500","400","300"])
})
