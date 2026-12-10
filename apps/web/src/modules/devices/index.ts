export type {
  Device,
  DeviceQr,
  DeviceStatus,
  DeviceWebhooks,
  DeviceType,
  InstagramDevice,
  MetaDevice,
  OfficialDevice,
  WhatsAppDevice,
} from "@/modules/devices/domain/entities/Device";
export {
  useDevicesList,
  useDeviceGroups,
} from "@/modules/devices/presentation/hooks/useDevices";
export {
  canSendNow,
  DEVICE_CAPABILITIES,
} from "@/modules/devices/presentation/utils/deviceCapabilities";
export {
  useQrPairingSession,
  type QrPairingSource,
  type QrPairingState,
} from "@/modules/devices/presentation/hooks/useQrPairing";
export { QrPairingStep } from "@/modules/devices/presentation/components/QrPairingStep";
export { HistorySyncWidget } from "@/modules/devices/presentation/components/HistorySyncWidget";
export { DevicesListPage } from "@/modules/devices/presentation/pages/DevicesListPage";
export { DeviceDetailPage } from "@/modules/devices/presentation/pages/DeviceDetailPage";
