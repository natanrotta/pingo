import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  GetRecordCustomFieldsUseCase,
  HideCustomFieldUseCase,
  LinkCustomFieldTemplateUseCase,
  SaveCustomFieldValuesUseCase,
  UnlinkCustomFieldTemplateUseCase,
  UpgradeCustomFieldTemplateUseCase,
} from "@modules/custom-fields/application/use-case/records";
import type { RecordRef } from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import type { RecordKind } from "@modules/custom-fields/domain/value-object/record-kind";

/** The custom fields of one contact, or of one deal. */
export class RecordCustomFieldsController {
  constructor(private readonly kind: RecordKind) {}

  async get(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetRecordCustomFieldsUseCase)
      .execute(this.recordOf(req));
    return res.status(200).json({ ok: true, data });
  }

  async link(req: Request, res: Response): Promise<Response> {
    const { templateId } = req.params as { templateId: string };
    const data = await container
      .resolve(LinkCustomFieldTemplateUseCase)
      .execute(this.recordOf(req), templateId);
    return res.status(200).json({ ok: true, data });
  }

  async unlink(req: Request, res: Response): Promise<Response> {
    const { templateId } = req.params as { templateId: string };
    const data = await container
      .resolve(UnlinkCustomFieldTemplateUseCase)
      .execute(this.recordOf(req), templateId);
    return res.status(200).json({ ok: true, data });
  }

  async upgrade(req: Request, res: Response): Promise<Response> {
    const { templateId } = req.params as { templateId: string };
    const data = await container
      .resolve(UpgradeCustomFieldTemplateUseCase)
      .execute(this.recordOf(req), templateId);
    return res.status(200).json({ ok: true, data });
  }

  async hideField(req: Request, res: Response): Promise<Response> {
    const { templateId, fieldId } = req.params as {
      templateId: string;
      fieldId: string;
    };
    const data = await container
      .resolve(HideCustomFieldUseCase)
      .execute(this.recordOf(req), templateId, fieldId);
    return res.status(200).json({ ok: true, data });
  }

  async saveValues(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(SaveCustomFieldValuesUseCase)
      .execute(this.recordOf(req), req.body);
    return res.status(200).json({ ok: true, data });
  }

  private recordOf(req: Request): RecordRef {
    const { id } = req.params as { id: string };
    return { kind: this.kind, accountId: req.auth.accountId, id };
  }
}
