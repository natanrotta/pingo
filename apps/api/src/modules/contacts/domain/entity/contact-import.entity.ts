import type {
  ContactImportCountersDTO,
  ContactImportDTO,
  ContactImportMappingDTO,
  ContactImportProgressDTO,
  ContactImportStatus,
} from "@pingo/shared-types";

export interface ContactImportProps {
  id: string;
  accountId: string;
  status: ContactImportStatus;
  fileName: string;
  mapping: ContactImportMappingDTO;
  totalRows: number;
  processedRows: number;
  counters: ContactImportCountersDTO;
  errorCode: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

/** A CSV file of contacts, read in the background a batch of lines at a
 *  time. */
export class ContactImport {
  constructor(private readonly props: ContactImportProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get status(): ContactImportStatus {
    return this.props.status;
  }

  get mapping(): ContactImportMappingDTO {
    return this.props.mapping;
  }

  get processedRows(): number {
    return this.props.processedRows;
  }

  /** Waiting for its mapping and the start. */
  get isPending(): boolean {
    return this.props.status === "PENDING";
  }

  get isProcessing(): boolean {
    return this.props.status === "PROCESSING";
  }

  public toProgress(): ContactImportProgressDTO {
    return {
      id: this.props.id,
      status: this.props.status,
      totalRows: this.props.totalRows,
      processedRows: this.props.processedRows,
      counters: { ...this.props.counters },
    };
  }

  public toJSON(): ContactImportDTO {
    return {
      ...this.toProgress(),
      fileName: this.props.fileName,
      mapping: { ...this.props.mapping },
      errorCode: this.props.errorCode,
      startedAt: this.props.startedAt?.toISOString() ?? null,
      completedAt: this.props.completedAt?.toISOString() ?? null,
      createdAt: this.props.createdAt.toISOString(),
    };
  }
}
