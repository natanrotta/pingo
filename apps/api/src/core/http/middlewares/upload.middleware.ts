import multer from "multer";
import { RequestHandler } from "express";
import {
  CONTACT_IMPORT_MAX_BYTES,
  MAX_IMAGE_UPLOAD_BYTES,
} from "@pingo/shared-types";
import { BadRequestError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { isAllowedImageMimeType } from "@shared/constant/image-upload";

const storage = multer.memoryStorage();

// `file.mimetype` is the client-declared multipart header — TRUSTED once it is
// on the allowlist, never VERIFIED against the bytes (no magic-number sniff
// anywhere in the chain). The allowlist excludes every type that can carry
// script (svg, html), so a lie here — SVG bytes declared `image/png` — is
// stored as `.png` with `ContentType: image/png` and renders as a broken
// image, not as SVG, for as long as the avatar origin never sniffs content
// (`X-Content-Type-Options: nosniff` on the bucket/CDN is the belt to this
// suspender). The use case derives the stored extension + ContentType from
// this allowlisted value, never from the filename (SEC-H6).
const imageFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  if (isAllowedImageMimeType(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new BadRequestError(
        "Invalid image file type",
        undefined,
        ErrorCodes.FILE_INVALID_TYPE,
      ),
    );
  }
};

// Single-image upload — used by the device photo endpoint. `memoryStorage` buffers
// the whole file in RAM, so the size ceiling (`MAX_IMAGE_UPLOAD_BYTES`)
// doubles as a memory guard.
export const uploadImage: RequestHandler = multer({
  storage,
  fileFilter: imageFilter,
  limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES },
}).single("file") as unknown as RequestHandler;

/** What a browser or a spreadsheet calls a CSV, and what some systems send
 *  when they do not know the type (nothing, or bytes). `text/plain` is left
 *  out: it is what a renamed file of anything says. */
const CSV_MIME_TYPES = new Set([
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "application/octet-stream",
  "",
]);

/** A `.csv` declared as a CSV. The bytes are only ever read as text, so a lie
 *  here is a file with no lines to import, never something that runs. */
export const isAllowedCsv = (file: {
  mimetype: string;
  originalname: string;
}): boolean =>
  CSV_MIME_TYPES.has(file.mimetype) &&
  file.originalname.toLowerCase().endsWith(".csv");

const csvFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  if (isAllowedCsv(file)) {
    cb(null, true);
  } else {
    cb(
      new BadRequestError(
        "Only .csv files are allowed",
        undefined,
        ErrorCodes.FILE_INVALID_TYPE,
      ),
    );
  }
};

const readCsv = multer({
  storage,
  fileFilter: csvFilter,
  limits: { fileSize: CONTACT_IMPORT_MAX_BYTES, files: 1 },
}).single("file") as unknown as RequestHandler;

// One CSV of an import of contacts, in memory: the size ceiling
// (`CONTACT_IMPORT_MAX_BYTES`) is the memory guard too. Past it, a 400
// `FILE_TOO_LARGE`, not multer's own error (a 500).
export const uploadCsv: RequestHandler = (req, res, next) =>
  readCsv(req, res, (error?: unknown) => {
    if (error instanceof multer.MulterError) {
      next(
        new BadRequestError(
          "File too large",
          undefined,
          error.code === "LIMIT_FILE_SIZE"
            ? ErrorCodes.FILE_TOO_LARGE
            : ErrorCodes.FILE_INVALID_TYPE,
        ),
      );
      return;
    }
    next(error);
  });
