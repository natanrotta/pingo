import type { Request, Response } from "express";
import type { ApiSuccessResponse, McpReferenceDTO } from "@pingo/shared-types";
import { mcpReference } from "@modules/public-api/application/service/mcp-catalog";

/** The reference of the MCP server for the dashboard: the same tools and
 *  prompts the server offers, read with the session. */
export class McpReferenceController {
  get(_req: Request, res: Response): void {
    const body: ApiSuccessResponse<McpReferenceDTO> = {
      ok: true,
      data: mcpReference(),
    };
    res.status(200).json(body);
  }
}
