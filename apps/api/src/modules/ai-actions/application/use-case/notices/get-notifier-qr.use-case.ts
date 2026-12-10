import { inject, injectable } from "tsyringe";
import type { DeviceQrResponseDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IWhatsAppGateway } from "@modules/devices/domain/provider/whatsapp-gateway.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";

/** The notifier's pairing QR, polled while its code is on screen. An account
 *  with no notifier reads a session that is not there. */
@injectable()
export class GetNotifierQrUseCase {
  constructor(
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.WhatsAppGateway)
    private readonly gateway: IWhatsAppGateway,
  ) {}

  async execute(accountId: string): Promise<DeviceQrResponseDTO> {
    const notifier = await this.devices.findNotifier(accountId);
    if (!notifier) return { status: "DISCONNECTED", qr: null };
    const qr =
      notifier.status === "QR_PENDING"
        ? await this.gateway.getQr(notifier.id)
        : null;
    return { status: notifier.status, qr };
  }
}
