import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QueryKey } from "@tanstack/react-query";
import { ErrorCodes } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { AppError } from "@/core/errors/AppError";
import { queryKeys } from "@/core/query/queryKeys";
import type {
  DeviceQr,
  DeviceStatus,
} from "@/modules/devices/domain/entities/Device";
import {
  useConnectDevice,
  useQrPoll,
  useRefreshDevice,
  useRefreshDeviceProfile,
} from "@/modules/devices/presentation/hooks/useDevices";

/** While the session is in one of these, there is something to wait for. */
const IN_PROGRESS = new Set<DeviceStatus>([
  "CONNECTING",
  "QR_PENDING",
  "CONNECTED",
]);

/**
 * - `starting`: the connect was asked and not answered yet.
 * - `waiting`: the session runs; `qrDataUrl` has the code once there is one.
 * - `connected`: the phone read it, or the saved pairing came back.
 * - `stopped`: the session ended before connecting (expired, refused).
 * - `failed`: the connect or the status could not be had.
 * - `gatewayDisabled`: WhatsApp is switched off on this server; no retry.
 */
export type QrPairingState =
  | "starting"
  | "waiting"
  | "connected"
  | "stopped"
  | "failed"
  | "gatewayDisabled";

/** Whose session is paired: how it starts, where its QR is read and what to
 *  refresh once it ends. Every member must keep its identity between renders. */
export interface QrPairingSource {
  /** Asks the API to start the session. Its own `onError` already toasts. */
  connect: () => Promise<unknown>;
  /** Each attempt reads under its own key. */
  qrKey: (attempt: number) => QueryKey;
  fetchQr: (signal: AbortSignal) => Promise<DeviceQr>;
  /** The session connected or stopped: the screens behind show the result. */
  onSettled: () => void;
  onConnected?: () => void;
}

/**
 * Connects a device's WhatsApp session while `isActive` (`useQrPairingSession`
 * over the device's connect, QR and caches).
 */
export function useQrPairing(deviceId: string, isActive: boolean) {
  const refreshDevice = useRefreshDevice();
  const { mutate: refreshProfile } = useRefreshDeviceProfile(deviceId);
  const { mutateAsync: connectMutate } = useConnectDevice();
  const source = useMemo<QrPairingSource>(
    () => ({
      connect: () => connectMutate(deviceId),
      qrKey: (attempt) => queryKeys.devices.qr(deviceId, attempt),
      fetchQr: (signal) => repositories.devices.getQr(deviceId, signal),
      onSettled: () => refreshDevice(deviceId),
      onConnected: () => refreshProfile(),
    }),
    [connectMutate, deviceId, refreshDevice, refreshProfile],
  );
  return useQrPairingSession(source, isActive);
}

/**
 * Pairs a WhatsApp session while `isActive`: fires `connect` once, then polls
 * its status and QR (every 3 s, `useQrPoll`) and draws the QR. Each activation
 * starts a new attempt, which never sees the answers of the one before. The
 * source's caches are refreshed when it connects or stops.
 */
export function useQrPairingSession(
  { connect, qrKey, fetchQr, onSettled, onConnected }: QrPairingSource,
  isActive: boolean,
) {
  // `started` only after the API accepted the connect: before it, the status is
  // still the old one and would look like a pairing that ended.
  const [phase, setPhase] = useState<
    "starting" | "started" | "failed" | "gatewayDisabled"
  >("starting");
  const [attempt, setAttempt] = useState(0);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const activeAttempt = useRef(0);
  const serial = useRef(0);
  /** Once connected, it stays so for this activation, whatever comes later:
   *  the poll stops and a later status never brings the QR back. */
  const [hasConnected, setHasConnected] = useState(false);

  const qrQuery = useQrPoll(
    qrKey(attempt),
    fetchQr,
    isActive && phase === "started" && !hasConnected,
  );
  const status = phase === "started" ? qrQuery.data?.status : undefined;
  const hasStopped = status !== undefined && !IN_PROGRESS.has(status);

  const start = useCallback(() => {
    setPhase("starting");
    setHasConnected(false);
    const current = ++serial.current;
    activeAttempt.current = current;
    setAttempt(current);
    // Strict Mode can detach the mutation observer before the request finishes.
    // Follow the request itself, ignoring results for closed or superseded attempts.
    void connect().then(
      () => {
        if (activeAttempt.current === current) setPhase("started");
      },
      (error: unknown) => {
        if (activeAttempt.current !== current) return;
        const gatewayDisabled =
          error instanceof AppError &&
          error.code === ErrorCodes.WA_GATEWAY_DISABLED;
        setPhase(gatewayDisabled ? "gatewayDisabled" : "failed");
      },
    );
  }, [connect]);

  // Connect exactly once per activation; forget everything when it ends.
  useEffect(() => {
    if (!isActive) {
      activeAttempt.current = 0;
      setHasConnected(false);
      setQrDataUrl(null);
      setPhase("starting");
      return;
    }
    if (activeAttempt.current) return;
    start();
  }, [isActive, start]);

  // Whatever happened here, the screens behind show the result.
  useEffect(() => {
    if (hasStopped) onSettled();
  }, [hasStopped, onSettled]);

  useEffect(() => {
    if (!isActive || status !== "CONNECTED" || hasConnected) return;
    setHasConnected(true);
    onConnected?.();
    onSettled();
  }, [isActive, status, hasConnected, onSettled, onConnected]);

  // Draw the live QR string whenever it rotates.
  const qr = qrQuery.data?.qr ?? null;
  useEffect(() => {
    if (!qr) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    import("qrcode").then(({default:QRCode})=>QRCode.toDataURL(qr, { width: 240, margin: 1 }))
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qr]);

  const { refetch } = qrQuery;
  const checkNow = useCallback(() => void refetch(), [refetch]);

  const state: QrPairingState =
    phase === "gatewayDisabled"
      ? "gatewayDisabled"
      : hasConnected || status === "CONNECTED"
        ? "connected"
        : phase === "failed" || qrQuery.isError
          ? "failed"
          : hasStopped
            ? "stopped"
            : phase === "starting"
              ? "starting"
              : "waiting";

  return {
    state,
    /** The QR as an image, while there is one to read. */
    qrDataUrl: state === "waiting" ? qrDataUrl : null,
    /** A new attempt, after `failed` or `stopped`. */
    retry: start,
    /** Asks for the status now instead of at the next poll. */
    checkNow,
  };
}
