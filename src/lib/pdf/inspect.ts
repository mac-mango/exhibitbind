import { PDFDocument } from "pdf-lib";
import type { ExhibitFileKind, ExhibitItem } from "../types";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasPdfMagic(bytes: Uint8Array): boolean {
  // PDF header "%PDF-" normally starts at byte 0, occasionally after a UTF-8 BOM or whitespace
  const scanLimit = Math.min(bytes.length, 64);
  for (let i = 0; i <= scanLimit - 5; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

function hasPngMagic(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function hasJpegMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}

function createExhibitId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `exh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Formats a byte count into a concise human-readable file size string.
 */
export function formatFileSize(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) {
    return `${Math.round(safe)} B`;
  }
  const kb = safe / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

/**
 * Derives a clean, court-ready exhibit title from a filename:
 * strips path and extension, replaces underscores and hyphens with spaces,
 * and normalizes whitespace.
 */
export function deriveExhibitTitle(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? fileName;
  const withoutExt = baseName.replace(/\.[^/.]+$/, "");
  const cleaned = withoutExt
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Untitled Exhibit";
}

/**
 * Detects whether a file is a supported exhibit type (`pdf`, `png`, or `jpg`).
 * Inspects magic bytes first, then falls back to MIME type and filename extension.
 */
export function detectFileKind(
  bytes: Uint8Array,
  fileName: string,
  mimeType?: string,
): ExhibitFileKind | null {
  if (bytes.length > 0) {
    if (hasPdfMagic(bytes)) return "pdf";
    if (hasPngMagic(bytes)) return "png";
    if (hasJpegMagic(bytes)) return "jpg";
  }

  const normalizedMime = (mimeType ?? "").trim().toLowerCase();
  if (normalizedMime === "application/pdf") return "pdf";
  if (normalizedMime === "image/png") return "png";
  if (normalizedMime === "image/jpeg" || normalizedMime === "image/jpg") {
    return "jpg";
  }

  const ext = fileName.trim().toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "png") return "png";
  if (ext === "jpg" || ext === "jpeg") return "jpg";

  return null;
}

const MIME_BY_KIND: Record<ExhibitFileKind, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
};

/**
 * Validates raw file bytes, verifies readability, extracts exact page count,
 * and returns a normalized `ExhibitItem`.
 */
export async function inspectFileBytes(params: {
  fileName: string;
  bytes: Uint8Array;
  mimeType?: string;
  title?: string;
  thumbnailUrl?: string;
}): Promise<ExhibitItem> {
  const { fileName, bytes, mimeType, title, thumbnailUrl } = params;

  if (!bytes || bytes.byteLength === 0) {
    throw new Error(`"${fileName}" is empty (0 bytes) and cannot be added.`);
  }

  const kind = detectFileKind(bytes, fileName, mimeType);
  if (!kind) {
    throw new Error(
      `Unsupported file format for "${fileName}". ExhibitBind supports PDF, PNG, and JPG/JPEG files.`,
    );
  }

  let pageCount = 1;

  if (kind === "pdf") {
    if (!hasPdfMagic(bytes)) {
      throw new Error(
        `"${fileName}" does not appear to be a valid PDF file (missing %PDF header).`,
      );
    }

    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(bytes, {
        ignoreEncryption: true,
        throwOnInvalidObject: false,
      });
    } catch {
      throw new Error(
        `Could not read "${fileName}". The PDF may be corrupted or use an unsupported encryption format.`,
      );
    }

    if (doc.isEncrypted) {
      throw new Error(
        `"${fileName}" is password-protected or encrypted. Please unlock or print it to a new unencrypted PDF before adding it to the binder.`,
      );
    }

    pageCount = doc.getPageCount();
    if (pageCount <= 0) {
      throw new Error(
        `"${fileName}" has no readable pages. If it is password-protected, please unlock it first.`,
      );
    }
  } else if (kind === "png") {
    if (!hasPngMagic(bytes)) {
      throw new Error(
        `"${fileName}" is not a valid PNG image (corrupted or mismatched file signature).`,
      );
    }
    pageCount = 1;
  } else if (kind === "jpg") {
    if (!hasJpegMagic(bytes)) {
      throw new Error(
        `"${fileName}" is not a valid JPEG image (corrupted or mismatched file signature).`,
      );
    }
    pageCount = 1;
  }

  return {
    id: createExhibitId(),
    title: title?.trim() || deriveExhibitTitle(fileName),
    fileName,
    fileSize: bytes.byteLength,
    kind,
    mimeType: MIME_BY_KIND[kind],
    bytes,
    pageCount,
    thumbnailUrl,
  };
}

/**
 * Inspects a browser `File` object, reading its bytes in-memory and creating
 * an object URL thumbnail for image exhibits when running in a browser context.
 */
export async function inspectUploadedFile(file: File): Promise<ExhibitItem> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detectedKind = detectFileKind(bytes, file.name, file.type);

  let thumbnailUrl: string | undefined;
  const canCreateObjectUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function";

  if (
    canCreateObjectUrl &&
    (detectedKind === "png" || detectedKind === "jpg")
  ) {
    thumbnailUrl = URL.createObjectURL(file);
  }

  try {
    return await inspectFileBytes({
      fileName: file.name,
      bytes,
      mimeType: file.type,
      thumbnailUrl,
    });
  } catch (err) {
    if (
      thumbnailUrl &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(thumbnailUrl);
    }
    throw err;
  }
}
