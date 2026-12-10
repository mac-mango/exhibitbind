import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ExhibitItem } from "../types";
import { inspectFileBytes } from "./inspect";

// ---------------------------------------------------------------------------
// Pure-JS PNG fallback encoder (used only in non-DOM environments like Node/Vitest)
// ---------------------------------------------------------------------------
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function writeUint32BE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeUint32BE(chunk, 0, data.length);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeUint32BE(chunk, 8 + data.length, crc);
  return chunk;
}

function zlibStore(raw: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + raw.length + numBlocks * 5 + 4);
  out[0] = 0x78; // CMF: deflate, 32K window
  out[1] = 0x01; // FLG: no dict, check bits

  let inPos = 0;
  let outPos = 2;
  for (let block = 0; block < numBlocks; block++) {
    const remaining = raw.length - inPos;
    const len = Math.min(maxBlock, remaining);
    const isFinal = block === numBlocks - 1 ? 1 : 0;
    const nlen = ~len & 0xffff;

    out[outPos++] = isFinal;
    out[outPos++] = len & 0xff;
    out[outPos++] = (len >>> 8) & 0xff;
    out[outPos++] = nlen & 0xff;
    out[outPos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(inPos, inPos + len), outPos);
    inPos += len;
    outPos += len;
  }

  writeUint32BE(out, outPos, adler32(raw));
  return out;
}

function generateFallbackPng(): Uint8Array {
  const width = 160;
  const height = 112;
  const stride = 1 + width * 3;
  const raw = new Uint8Array(stride * height);

  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // Filter type 0 (None)
    for (let x = 0; x < width; x++) {
      let r = 248;
      let g = 250;
      let b = 252;

      if (y < 20) {
        // Dark navy portal header bar
        r = 20;
        g = 33;
        b = 58;
      } else if (y >= 32 && y < 44 && x >= 10 && x < width - 10) {
        // Table header row
        r = 226;
        g = 232;
        b = 240;
      } else if (
        (y >= 52 && y < 66 && x >= 10 && x < width - 10) ||
        (y >= 72 && y < 86 && x >= 10 && x < width - 10)
      ) {
        // Highlighted overcharge rows
        r = 254;
        g = 226;
        b = 226;
      } else if (y >= 92 && y < 104 && x >= 92 && x < width - 10) {
        // Red total badge
        r = 185;
        g = 28;
        b = 28;
      }

      const px = rowOff + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const ihdr = new Uint8Array(13);
  writeUint32BE(ihdr, 0, width);
  writeUint32BE(ihdr, 4, height);
  ihdr[8] = 8; // Bit depth
  ihdr[9] = 2; // Color type: Truecolor RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk("IHDR", ihdr);
  const idatChunk = makePngChunk("IDAT", zlibStore(raw));
  const iendChunk = makePngChunk("IEND", new Uint8Array(0));

  const png = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let pos = 0;
  png.set(signature, pos);
  pos += signature.length;
  png.set(ihdrChunk, pos);
  pos += ihdrChunk.length;
  png.set(idatChunk, pos);
  pos += idatChunk.length;
  png.set(iendChunk, pos);
  return png;
}

// Valid 64x48 baseline DCT JPEG fallback (warm-paper receipt with navy header & red disputed box)
const FALLBACK_JPEG_BASE64 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHCAkIBgoJCAkMCwoMDxoRDw4ODx8WGBMaJSEnJiQh" +
  "JCMpLjsyKSw4LCMkM0Y0OD0/QkNCKDFITUhATTtBQj//2wBDAQsMDA8NDx4RER4/KiQqPz8/Pz8/" +
  "Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz//wAARCAAwAEADASIA" +
  "AhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQA" +
  "AAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3" +
  "ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWm" +
  "p6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEA" +
  "AwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSEx" +
  "BhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElK" +
  "U1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3" +
  "uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDtL68a" +
  "BtXvL7WbqxsrO4SICGKNgoMcZ7xsxJZzWR/wl2g/9DjqH/gIn/xipfFdtPd+GvFUFrBJPM95Dtji" +
  "QsxwluTgDnoK8p/4RzXf+gLqP/gK/wDhTpwjJXbCUmnoeo/8JdoP/Q46h/4CJ/8AGKP+Eu0H/ocd" +
  "Q/8AARP/AIxXl3/COa7/ANAXUf8AwFf/AAo/4RzXf+gLqP8A4Cv/AIVfsodyeeXY9R/4S7Qf+hx1" +
  "D/wET/4xR/wl2g/9DjqH/gIn/wAYry7/AIRzXf8AoC6j/wCAr/4Uf8I5rv8A0BdR/wDAV/8ACj2U" +
  "O4c8ux6j/wAJdoP/AEOOof8AgIn/AMYrXsbxp20i8sdZur6yvLh4iJoo1DARyHtGrAhkFeL/APCO" +
  "a7/0BdR/8BX/AMK9W8KW09p4a8KwXUEkEyXk26OVCrDKXBGQeehqKkIxV0yoybep0elf8hHWv+vx" +
  "f/RENadZmlf8hHWv+vxf/RENadYGgUUVj63rFxp17Y2lnp/22e88zavnCPGwAnkjHQn8qG7FQg5v" +
  "libFFc9/a3iH/oWP/KhH/hR/a3iH/oWP/KhH/hS5kaewn3X/AIFH/M6GszVf+Qjov/X43/oias24" +
  "1zXba2luJ/DW2KJC7t9vjOABkngValufto8OXezZ58/mbc527raU4z+NCaZM6UoK7tbyaf5FjSv+" +
  "QjrX/X4v/oiGtOsWKS8sdS1IjS7q4juLhZY5IXiwR5Ua/wATg5yp7VP/AGld/wDQC1D/AL7t/wD4" +
  "7TMzTrmvEE8Nt4s8OzXMqQxL9p3PIwVR8gHJNaX9pXf/AEAtQ/77t/8A47Ve7kF7s+2eGLm42Z2+" +
  "aLZ9ueuMyewpNXRpSmoSu9rNferFv+3NH/6Ctj/4Ep/jR/bmj/8AQVsf/AlP8azPstn/ANCa3/fq" +
  "0/8AjlH2Wz/6E1v+/Vp/8co94r9z5/gSa5rOlS6BqMcWp2bu9rIqqs6kklTgAZqO0/5BnhL/AHk/" +
  "9JZKPstn/wBCa3/fq0/+OVOftNze6UkekXFpBazFy0jQhVXypEAARyerDtQk73YTnDk5Y33vqf/Z";

function decodeBase64(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function canvasToBytes(
  canvas: HTMLCanvasElement,
  mimeType: "image/png" | "image/jpeg",
  quality?: number,
): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== "function") {
      resolve(null);
      return;
    }
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        blob
          .arrayBuffer()
          .then((buf) => resolve(new Uint8Array(buf)))
          .catch(() => resolve(null));
      },
      mimeType,
      quality,
    );
  });
}

function createBlobThumbnail(
  bytes: Uint8Array,
  mimeType: string,
): string | undefined {
  if (
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof Blob === "undefined"
  ) {
    return undefined;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return URL.createObjectURL(new Blob([copy], { type: mimeType }));
}

// ---------------------------------------------------------------------------
// Exhibit 1: Master_Services_Agreement_2024.pdf (3 pages: 2 Portrait + 1 Landscape)
// ---------------------------------------------------------------------------
async function createMasterServicesAgreementPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const times = await doc.embedFont(StandardFonts.TimesRoman);
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const helv = await doc.embedFont(StandardFonts.Helvetica);

  const navy = rgb(0.08, 0.13, 0.22);
  const ink = rgb(0.15, 0.17, 0.21);
  const muted = rgb(0.42, 0.46, 0.53);
  const rule = rgb(0.78, 0.81, 0.86);

  // Page 1: Portrait US Letter (612 x 792)
  const p1 = doc.addPage([612, 792]);
  p1.drawText("MASTER LOGISTICS & FULFILLMENT SERVICES AGREEMENT", {
    x: 68,
    y: 724,
    size: 15,
    font: timesBold,
    color: navy,
  });
  p1.drawText("Contract Ref. No. MSA-2024-0819  |  Effective Date: March 1, 2024", {
    x: 68,
    y: 704,
    size: 9.5,
    font: helv,
    color: muted,
  });
  p1.drawLine({
    start: { x: 68, y: 694 },
    end: { x: 544, y: 694 },
    thickness: 1.2,
    color: navy,
  });

  const p1Blocks: Array<{ heading: string; lines: string[] }> = [
    {
      heading: "1. PARTIES AND RECITALS",
      lines: [
        'This Master Services Agreement ("Agreement") is entered into as of March 1, 2024 by and',
        'between Daniel Smith d/b/a Pacific Ridge Supply Co. ("Client") and Acme Logistics, Inc.,',
        'a Delaware corporation with principal offices in San Francisco, California ("Provider").',
        "Client engages Provider to perform warehousing, cross-dock pallet handling, and regional",
        "freight distribution in strict accordance with the fixed rate caps set forth in Schedule A.",
      ],
    },
    {
      heading: "2. SCOPE OF WAREHOUSING AND FREIGHT SERVICES",
      lines: [
        "Provider shall receive, inspect, store, and dispatch Client's commercial freight pallets from",
        "Provider's Oakland Distribution Facility. Provider shall issue signed pallet inspection receipts",
        "for every inbound and outbound transfer and maintain accurate electronic inventory logs.",
      ],
    },
    {
      heading: "4.2 BILLING, FIXED RATE CAP, AND OVERCHARGE PROTECTION",
      lines: [
        "All recurring storage, pallet handling, and regional LTL freight charges shall be invoiced",
        "strictly at the Guaranteed Tier-1 Contract Rates listed in Schedule A. Provider expressly",
        "covenants that aggregate monthly charges for baseline volume (up to 450 pallets/month)",
        "SHALL NOT EXCEED $14,250.00 per calendar month absent a written Change Order executed",
        "by both parties. Unilateral rate table revisions or fuel surcharge multipliers exceeding 4.5%",
        "are void ab initio and must be credited within ten (10) business days of written dispute.",
      ],
    },
    {
      heading: "5. DELIVERY STANDARDS AND SHORT-SHIPMENT LIABILITY",
      lines: [
        "Provider bears full risk of loss for verified pallet shortages documented on a signed dock",
        "inspection receipt. Any shipment short by more than two (2) pallets constitutes a Material",
        "Service Failure entitling Client to immediate replacement credit and liquidated damages.",
      ],
    },
  ];

  let y = 668;
  for (const block of p1Blocks) {
    p1.drawText(block.heading, { x: 68, y, size: 11, font: timesBold, color: navy });
    y -= 18;
    for (const line of block.lines) {
      p1.drawText(line, { x: 68, y, size: 10.5, font: times, color: ink });
      y -= 15;
    }
    y -= 14;
  }
  p1.drawText("Page 1 of 3  -  Master Services Agreement (MSA-2024-0819)", {
    x: 68,
    y: 44,
    size: 8.5,
    font: helv,
    color: muted,
  });

  // Page 2: Portrait US Letter (612 x 792) - Liability & Signatures
  const p2 = doc.addPage([612, 792]);
  p2.drawText("MASTER SERVICES AGREEMENT (CONTINUED)", {
    x: 68,
    y: 724,
    size: 13,
    font: timesBold,
    color: navy,
  });
  p2.drawLine({
    start: { x: 68, y: 712 },
    end: { x: 544, y: 712 },
    thickness: 0.8,
    color: rule,
  });

  const p2Blocks: Array<{ heading: string; lines: string[] }> = [
    {
      heading: "8. MATERIAL BREACH, NOTICE, AND 15-DAY CURE PERIOD",
      lines: [
        "In the event either party fails to perform a material obligation, including overbilling in",
        "violation of Section 4.2 or failure to deliver verified pallet quantities, the non-breaching",
        "party may deliver written Notice of Material Breach. Failure to cure and issue full monetary",
        "reimbursement within fifteen (15) calendar days entitles the non-breaching party to terminate",
        "for cause and pursue all remedies at law and equity, including reasonable attorney's fees.",
      ],
    },
    {
      heading: "9. LIMITATION OF LIABILITY CARVE-OUT",
      lines: [
        "Nothing in this Agreement shall cap or limit Provider's liability for: (a) willful overbilling",
        "or unauthorized surcharges collected in breach of Section 4.2; (b) documented short-shipped",
        "inventory verified on warehouse inspection receipts; or (c) gross negligence.",
      ],
    },
    {
      heading: "10. GOVERNING LAW AND VENUE",
      lines: [
        "This Agreement shall be governed by the laws of the State of California. Exclusive venue for",
        "any dispute shall lie in the Superior Court of California, County of San Francisco.",
      ],
    },
  ];

  y = 684;
  for (const block of p2Blocks) {
    p2.drawText(block.heading, { x: 68, y, size: 11, font: timesBold, color: navy });
    y -= 18;
    for (const line of block.lines) {
      p2.drawText(line, { x: 68, y, size: 10.5, font: times, color: ink });
      y -= 15;
    }
    y -= 16;
  }

  // Signature block
  p2.drawText("IN WITNESS WHEREOF, the parties have executed this Agreement as of March 1, 2024:", {
    x: 68,
    y: 340,
    size: 10.5,
    font: timesBold,
    color: ink,
  });

  p2.drawLine({ start: { x: 68, y: 278 }, end: { x: 268, y: 278 }, thickness: 0.8, color: ink });
  p2.drawText("/s/ Daniel Smith", { x: 74, y: 284, size: 12, font: timesBold, color: navy });
  p2.drawText("Daniel Smith, Principal", { x: 68, y: 264, size: 9.5, font: helvBold, color: ink });
  p2.drawText("Pacific Ridge Supply Co. (Client)", { x: 68, y: 250, size: 9, font: helv, color: muted });

  p2.drawLine({ start: { x: 324, y: 278 }, end: { x: 524, y: 278 }, thickness: 0.8, color: ink });
  p2.drawText("/s/ Marcus Chen", { x: 330, y: 284, size: 12, font: timesBold, color: navy });
  p2.drawText("Marcus Chen, VP of Operations", { x: 324, y: 264, size: 9.5, font: helvBold, color: ink });
  p2.drawText("Acme Logistics, Inc. (Provider)", { x: 324, y: 250, size: 9, font: helv, color: muted });

  p2.drawText("Page 2 of 3  -  Master Services Agreement (MSA-2024-0819)", {
    x: 68,
    y: 44,
    size: 8.5,
    font: helv,
    color: muted,
  });

  // Page 3: LANDSCAPE (792 x 612) Schedule A Fee Table
  const p3 = doc.addPage([792, 612]);
  p3.drawRectangle({
    x: 42,
    y: 530,
    width: 708,
    height: 40,
    color: navy,
  });
  p3.drawText("SCHEDULE A - GUARANTEED TIER-1 RATE TABLE & MONTHLY FEE CAP (LANDSCAPE)", {
    x: 56,
    y: 545,
    size: 13,
    font: helvBold,
    color: rgb(1, 1, 1),
  });
  p3.drawText(
    "Attached to and incorporated into Master Services Agreement MSA-2024-0819 (Effective March 1, 2024 - February 28, 2026)",
    {
      x: 42,
      y: 510,
      size: 9.5,
      font: helv,
      color: muted,
    },
  );

  const cols = [42, 128, 355, 455, 555, 650];
  const headers = ["LINE CODE", "SERVICE DESCRIPTION", "UNIT", "CONTRACT RATE", "MAX MONTHLY", "CAP STATUS"];
  p3.drawRectangle({ x: 42, y: 468, width: 708, height: 26, color: rgb(0.92, 0.94, 0.97) });
  headers.forEach((h, i) => {
    p3.drawText(h, { x: cols[i] + 6, y: 477, size: 8.5, font: helvBold, color: navy });
  });

  const rows = [
    ["STR-101", "Climate-Controlled Pallet Storage (Bay 4-7)", "Per Pallet/Mo", "$14.50", "$6,525.00", "LOCKED"],
    ["HND-204", "Inbound / Outbound Cross-Dock Handling", "Per Pallet", "$8.00", "$3,600.00", "LOCKED"],
    ["FRT-308", "Regional Bay Area LTL Linehaul Delivery", "Per Load", "$410.00", "$3,280.00", "LOCKED"],
    ["FSC-401", "Capped Fuel Surcharge Adjustment (Max 4.5%)", "% of Freight", "4.50% Max", "$495.00", "CAPPED"],
    ["ADM-500", "EDI Portal Access & Inventory Reporting", "Flat Monthly", "$350.00", "$350.00", "FIXED"],
  ];

  let ry = 442;
  rows.forEach((r, idx) => {
    if (idx % 2 === 1) {
      p3.drawRectangle({ x: 42, y: ry - 8, width: 708, height: 28, color: rgb(0.97, 0.98, 0.99) });
    }
    p3.drawLine({ start: { x: 42, y: ry - 8 }, end: { x: 750, y: ry - 8 }, thickness: 0.5, color: rule });
    r.forEach((val, ci) => {
      p3.drawText(val, {
        x: cols[ci] + 6,
        y: ry + 2,
        size: 9.5,
        font: ci === 0 || ci === 5 ? helvBold : helv,
        color: ci === 5 ? rgb(0.08, 0.44, 0.25) : ink,
      });
    });
    ry -= 28;
  });

  p3.drawRectangle({
    x: 42,
    y: ry - 14,
    width: 708,
    height: 34,
    color: rgb(0.95, 0.96, 0.99),
    borderColor: navy,
    borderWidth: 1,
  });
  p3.drawText("TOTAL CONTRACTED MONTHLY CEILING (SECTION 4.2 HARD CAP):", {
    x: 52,
    y: ry - 1,
    size: 10.5,
    font: helvBold,
    color: navy,
  });
  p3.drawText("$14,250.00 / MONTH", {
    x: 560,
    y: ry - 1,
    size: 11.5,
    font: helvBold,
    color: navy,
  });

  p3.drawText(
    "Note: Landscape Schedule A (11 x 8.5 in) automatically scaled & standardized into portrait binder by ExhibitBind.",
    { x: 42, y: 42, size: 8.5, font: helv, color: muted },
  );

  return doc.save();
}

// ---------------------------------------------------------------------------
// Exhibit 2: Billing_Portal_Overcharge_Screenshot.png (Browser Canvas + Node Fallback)
// ---------------------------------------------------------------------------
async function createBillingPortalScreenshotPng(): Promise<Uint8Array> {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 760;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      // Browser window chrome
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(0, 0, 1100, 760);

      // Top app bar
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, 1100, 68);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(28, 20, 28, 28);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px system-ui, -apple-system, sans-serif";
      ctx.fillText("ACME LOGISTICS  |  Enterprise Billing Portal", 68, 41);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px monospace";
      ctx.fillText("Account: PAC-RIDGE-0819   |   Captured: Oct 12, 2025 14:22 PDT", 590, 40);

      // Alert banner
      ctx.fillStyle = "#fef2f2";
      ctx.fillRect(36, 92, 1028, 56);
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 2;
      ctx.strokeRect(36, 92, 1028, 56);
      ctx.fillStyle = "#991b1b";
      ctx.font = "bold 16px system-ui, sans-serif";
      ctx.fillText("RATE VARIANCE ALERT  -  INVOICE #INV-2025-8841 EXCEEDS MSA §4.2 CAP BY $12,550.00 (+88.1%)", 56, 126);

      // Invoice Summary Card
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(36, 168, 1028, 110);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(36, 168, 1028, 110);

      const stats = [
        { label: "INVOICE NUMBER", value: "INV-2025-8841", color: "#0f172a" },
        { label: "BILLING PERIOD", value: "September 2025", color: "#0f172a" },
        { label: "CONTRACTED CAP (MSA §4.2)", value: "$14,250.00", color: "#15803d" },
        { label: "AMOUNT BILLED", value: "$26,800.00", color: "#dc2626" },
      ];
      stats.forEach((s, idx) => {
        const sx = 60 + idx * 250;
        ctx.fillStyle = "#64748b";
        ctx.font = "bold 12px system-ui, sans-serif";
        ctx.fillText(s.label, sx, 206);
        ctx.fillStyle = s.color;
        ctx.font = "bold 26px system-ui, sans-serif";
        ctx.fillText(s.value, sx, 246);
      });

      // Line Items Table
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(36, 300, 1028, 360);
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(36, 300, 1028, 360);

      ctx.fillStyle = "#1e293b";
      ctx.fillRect(36, 300, 1028, 42);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillText("CODE", 56, 326);
      ctx.fillText("CHARGE DESCRIPTION", 160, 326);
      ctx.fillText("CONTRACTED", 570, 326);
      ctx.fillText("BILLED", 730, 326);
      ctx.fillText("OVERCHARGE", 890, 326);

      const lineItems = [
        { code: "STR-101", desc: "Pallet Storage (450 pallets - Unapproved Tier-3 Rate)", cap: "$6,525.00", billed: "$11,925.00", diff: "+$5,400.00", flagged: true },
        { code: "HND-204", desc: "Cross-Dock Handling (Unauthorized Peak Multiplier)", cap: "$3,600.00", billed: "$6,850.00", diff: "+$3,250.00", flagged: true },
        { code: "FRT-308", desc: "Bay Area Regional LTL Linehaul (8 Loads)", cap: "$3,280.00", billed: "$3,280.00", diff: "$0.00", flagged: false },
        { code: "FSC-401", desc: "Fuel Surcharge (Billed at 24.0% vs 4.5% Cap)", cap: "$495.00", billed: "$4,395.00", diff: "+$3,900.00", flagged: true },
        { code: "ADM-500", desc: "EDI Portal Access & Inventory Reporting", cap: "$350.00", billed: "$350.00", diff: "$0.00", flagged: false },
      ];

      lineItems.forEach((item, i) => {
        const ry = 342 + i * 54;
        if (item.flagged) {
          ctx.fillStyle = "#fee2e2";
          ctx.fillRect(37, ry, 1026, 54);
          ctx.fillStyle = "#dc2626";
          ctx.fillRect(37, ry, 6, 54);
        } else if (i % 2 === 1) {
          ctx.fillStyle = "#f8fafc";
          ctx.fillRect(37, ry, 1026, 54);
        }
        ctx.strokeStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.moveTo(36, ry + 54);
        ctx.lineTo(1064, ry + 54);
        ctx.stroke();

        ctx.fillStyle = "#0f172a";
        ctx.font = "bold 14px monospace";
        ctx.fillText(item.code, 56, ry + 32);
        ctx.font = "14px system-ui, sans-serif";
        ctx.fillText(item.desc, 160, ry + 32);
        ctx.font = "14px monospace";
        ctx.fillText(item.cap, 570, ry + 32);
        ctx.fillStyle = item.flagged ? "#b91c1c" : "#0f172a";
        ctx.font = item.flagged ? "bold 14px monospace" : "14px monospace";
        ctx.fillText(item.billed, 730, ry + 32);
        ctx.fillStyle = item.flagged ? "#dc2626" : "#64748b";
        ctx.fillText(item.diff, 890, ry + 32);
      });

      // Totals Footer
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(36, 612, 1028, 48);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 15px system-ui, sans-serif";
      ctx.fillText("INVOICE TOTALS", 160, 642);
      ctx.fillStyle = "#15803d";
      ctx.font = "bold 16px monospace";
      ctx.fillText("$14,250.00", 570, 642);
      ctx.fillStyle = "#dc2626";
      ctx.fillText("$26,800.00", 730, 642);
      ctx.fillText("+$12,550.00", 890, 642);

      ctx.fillStyle = "#64748b";
      ctx.font = "12px monospace";
      ctx.fillText("URL: https://portal.acmelogistics.example/invoices/INV-2025-8841  |  Status: DISPUTED BY CLIENT", 36, 706);

      const bytes = await canvasToBytes(canvas, "image/png");
      if (bytes && bytes.byteLength > 0) return bytes;
    }
  }
  return generateFallbackPng();
}

// ---------------------------------------------------------------------------
// Exhibit 3: Demand_Letter_and_Cure_Notice.pdf (2-page formal letterhead)
// ---------------------------------------------------------------------------
async function createDemandLetterPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const times = await doc.embedFont(StandardFonts.TimesRoman);
  const timesItalic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const helv = await doc.embedFont(StandardFonts.Helvetica);

  const navy = rgb(0.08, 0.13, 0.22);
  const ink = rgb(0.14, 0.16, 0.2);
  const muted = rgb(0.42, 0.46, 0.53);
  const brass = rgb(0.56, 0.45, 0.24);

  // Page 1
  const p1 = doc.addPage([612, 792]);
  p1.drawText("VANCE & MERCER LLP", { x: 204, y: 734, size: 17, font: timesBold, color: navy });
  p1.drawText("ATTORNEYS AT LAW   |   ONE EMBARCADERO CENTER, SUITE 2400   |   SAN FRANCISCO, CA 94111", {
    x: 84,
    y: 716,
    size: 8.2,
    font: helv,
    color: muted,
  });
  p1.drawLine({ start: { x: 64, y: 706 }, end: { x: 548, y: 706 }, thickness: 1.5, color: navy });
  p1.drawLine({ start: { x: 64, y: 702 }, end: { x: 548, y: 702 }, thickness: 0.6, color: brass });

  p1.drawText("October 14, 2025", { x: 68, y: 672, size: 10.5, font: times, color: ink });
  p1.drawText("VIA CERTIFIED MAIL AND ELECTRONIC MAIL", { x: 68, y: 650, size: 9.5, font: helvBold, color: navy });

  const addressee = [
    "Office of the General Counsel",
    "Acme Logistics, Inc.",
    "550 Howard Street, Suite 900",
    "San Francisco, CA 94105",
  ];
  let y = 626;
  for (const line of addressee) {
    p1.drawText(line, { x: 68, y, size: 10.5, font: times, color: ink });
    y -= 15;
  }

  y -= 10;
  p1.drawText("RE:  NOTICE OF MATERIAL BREACH AND 15-DAY CURE DEMAND", {
    x: 68,
    y,
    size: 11,
    font: timesBold,
    color: navy,
  });
  y -= 16;
  p1.drawText("       Master Services Agreement No. MSA-2024-0819  |  Invoice #INV-2025-8841  |  Receipt #WH-9042", {
    x: 68,
    y,
    size: 9.5,
    font: timesItalic,
    color: muted,
  });

  y -= 28;
  p1.drawText("Dear General Counsel:", { x: 68, y, size: 10.5, font: times, color: ink });
  y -= 22;

  const paragraphs = [
    [
      "This firm represents Daniel Smith d/b/a Pacific Ridge Supply Co. ('Client') in connection with",
      "the Master Services Agreement dated March 1, 2024 ('Agreement'). Please accept this letter as",
      "formal written Notice of Material Breach pursuant to Section 8 of the Agreement.",
    ],
    [
      "1. Unauthorized Overbilling in Violation of Section 4.2: On October 3, 2025, Acme Logistics",
      "issued Invoice #INV-2025-8841 totaling $26,800.00 for September 2025 services. Under Section",
      "4.2 and Schedule A, Client's monthly charges are strictly capped at $14,250.00. Acme's billing",
      "portal applied unauthorized Tier-3 storage rates and a 24.0% fuel surcharge (nearly five times",
      "the 4.5% contractual ceiling), resulting in an immediate overcharge of $12,550.00.",
    ],
    [
      "2. Verified Short Shipment (Receipt #WH-9042): On October 9, 2025, Acme delivered only 34 of",
      "42 scheduled pallets to Client's San Jose distribution point. Both Acme's driver and the dock",
      "inspector signed Freight Receipt #WH-9042 confirming an eight (8) pallet shortage valued at",
      "$19,640.00 in wholesale inventory loss.",
    ],
    [
      "3. Demand for Cure Within Fifteen (15) Calendar Days: Pursuant to Section 8, Client demands",
      "that Acme Logistics: (a) issue a corrected September invoice not exceeding $14,250.00; and",
      "(b) remit $19,640.00 for the eight missing pallets on or before October 29, 2025.",
    ],
  ];

  for (const para of paragraphs) {
    for (const line of para) {
      p1.drawText(line, { x: 68, y, size: 10.5, font: times, color: ink });
      y -= 15.5;
    }
    y -= 12;
  }

  p1.drawText("Page 1 of 2  -  Vance & Mercer LLP  |  Notice of Material Breach", {
    x: 68,
    y: 44,
    size: 8.5,
    font: helv,
    color: muted,
  });

  // Page 2
  const p2 = doc.addPage([612, 792]);
  p2.drawText("VANCE & MERCER LLP  -  October 14, 2025  -  Page 2", {
    x: 68,
    y: 730,
    size: 9.5,
    font: helv,
    color: muted,
  });
  p2.drawLine({ start: { x: 68, y: 718 }, end: { x: 544, y: 718 }, thickness: 0.7, color: rgb(0.8, 0.82, 0.86) });

  const p2Paras = [
    [
      "4. Preservation of Evidence: Please ensure that Acme Logistics immediately preserves all",
      "billing system rate-table logs, EDI audit trails, warehouse CCTV recordings from October 8-9,",
      "2025, and internal correspondence regarding the rate-table migration acknowledged by VP of",
      "Operations Marcus Chen on October 11, 2025.",
    ],
    [
      "If Acme fails to cure these breaches in full on or before October 29, 2025, Client is prepared",
      "to file suit in the Superior Court of California, County of San Francisco, seeking compensatory",
      "damages, restitution, statutory interest, and attorney's fees pursuant to Section 8.",
    ],
    [
      "Nothing in this correspondence shall be construed as a waiver of any rights or remedies,",
      "all of which are expressly reserved.",
    ],
  ];

  y = 682;
  for (const para of p2Paras) {
    for (const line of para) {
      p2.drawText(line, { x: 68, y, size: 10.5, font: times, color: ink });
      y -= 15.5;
    }
    y -= 14;
  }

  y -= 16;
  p2.drawText("Very truly yours,", { x: 68, y, size: 10.5, font: times, color: ink });
  y -= 36;
  p2.drawText("/s/ Elena Vance", { x: 68, y, size: 13, font: timesBold, color: navy });
  y -= 18;
  p2.drawText("Elena Vance, Esq. (SBN 291408)", { x: 68, y, size: 10.5, font: timesBold, color: ink });
  y -= 15;
  p2.drawText("Partner, Commercial Litigation Practice", { x: 68, y, size: 10, font: times, color: muted });
  y -= 15;
  p2.drawText("Vance & Mercer LLP  |  Counsel for Daniel Smith", { x: 68, y, size: 10, font: times, color: muted });
  y -= 28;
  p2.drawText("cc: Daniel Smith; Marcus Chen (VP Operations, Acme Logistics, Inc.)", {
    x: 68,
    y,
    size: 9.5,
    font: timesItalic,
    color: muted,
  });

  return doc.save();
}

// ---------------------------------------------------------------------------
// Exhibit 4: Warehouse_Inspection_Receipt_Photo.jpg (Browser Canvas + Node Fallback)
// ---------------------------------------------------------------------------
async function createWarehouseReceiptJpg(): Promise<Uint8Array> {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      // Desk background with subtle shadow under scanned paper
      ctx.fillStyle = "#d6cfc2";
      ctx.fillRect(0, 0, 1000, 720);

      // Warm-paper receipt sheet
      ctx.fillStyle = "#faf5ea";
      ctx.fillRect(42, 34, 916, 652);
      ctx.strokeStyle = "#8c7f6b";
      ctx.lineWidth = 2;
      ctx.strokeRect(42, 34, 916, 652);

      // Subtle paper scan texture bands
      ctx.fillStyle = "rgba(120, 100, 75, 0.035)";
      for (let i = 0; i < 652; i += 6) {
        ctx.fillRect(42, 34 + i, 916, 2);
      }

      // Header
      ctx.fillStyle = "#1f2937";
      ctx.font = "bold 24px Georgia, serif";
      ctx.fillText("FREIGHT DELIVERY & PALLET INSPECTION RECEIPT", 78, 94);
      ctx.font = "bold 18px monospace";
      ctx.fillStyle = "#334155";
      ctx.fillText("RECEIPT NO: #WH-9042", 700, 94);

      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(78, 114);
      ctx.lineTo(920, 114);
      ctx.stroke();

      // Metadata grid
      ctx.fillStyle = "#1e293b";
      ctx.font = "15px monospace";
      ctx.fillText("DATE / TIME:   October 9, 2025  -  09:42 AM PDT", 78, 152);
      ctx.fillText("CARRIER:       Acme Logistics, Inc. (Truck #AL-409)", 78, 182);
      ctx.fillText("CONSIGNEE:     Pacific Ridge Supply Co. - San Jose Dock B", 78, 212);
      ctx.fillText("MANIFEST REF:  BOL-2025-1009-SJ", 78, 242);

      // Pallet Count Box
      ctx.fillStyle = "#f3ecdc";
      ctx.fillRect(78, 274, 842, 154);
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(78, 274, 842, 154);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 15px monospace";
      ctx.fillText("MANIFESTED PALLETS", 110, 314);
      ctx.fillText("RECEIVED PALLETS", 390, 314);
      ctx.fillText("VARIANCE / SHORTAGE", 660, 314);

      ctx.font = "bold 46px monospace";
      ctx.fillStyle = "#1e293b";
      ctx.fillText("42", 155, 384);
      ctx.fillText("34", 435, 384);
      ctx.fillStyle = "#b91c1c";
      ctx.fillText("-8 SHORT", 650, 384);

      // Inspector notes
      ctx.fillStyle = "#1e293b";
      ctx.font = "bold 14px monospace";
      ctx.fillText("DOCK INSPECTOR NOTES:", 78, 468);
      ctx.font = "15px Georgia, serif";
      ctx.fillText(
        "Seal #88412 intact on arrival, but manifest pallets #35-#42 (SKU PR-900 Commercial Valves)",
        78,
        496,
      );
      ctx.fillText(
        "were absent from trailer. Driver confirmed pallets left at Oakland Bay 4 staging area.",
        78,
        520,
      );

      // Signature lines + scrawl
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(78, 616);
      ctx.lineTo(420, 616);
      ctx.moveTo(520, 616);
      ctx.lineTo(880, 616);
      ctx.stroke();

      // Handwritten signature scrawl 1
      ctx.strokeStyle = "#1e3a8a";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(100, 602);
      ctx.bezierCurveTo(130, 566, 155, 618, 195, 588);
      ctx.bezierCurveTo(225, 566, 260, 612, 310, 594);
      ctx.stroke();

      // Handwritten signature scrawl 2
      ctx.beginPath();
      ctx.moveTo(548, 604);
      ctx.bezierCurveTo(585, 574, 615, 615, 665, 586);
      ctx.bezierCurveTo(700, 570, 745, 610, 792, 592);
      ctx.stroke();

      ctx.fillStyle = "#475569";
      ctx.font = "13px monospace";
      ctx.fillText("R. Morales - Receiving Dock Inspector", 78, 640);
      ctx.fillText("T. Jenkins - Acme Logistics Driver", 520, 640);

      // Red angled rubber stamp: DISPUTED / SHORT SHIPMENT
      ctx.save();
      ctx.translate(650, 495);
      ctx.rotate(-0.19);
      ctx.strokeStyle = "rgba(185, 28, 28, 0.88)";
      ctx.lineWidth = 5;
      ctx.strokeRect(-185, -42, 370, 84);
      ctx.lineWidth = 2;
      ctx.strokeRect(-177, -34, 354, 68);
      ctx.fillStyle = "rgba(185, 28, 28, 0.9)";
      ctx.font = "bold 24px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DISPUTED / SHORT SHIPMENT", 0, -2);
      ctx.font = "bold 14px monospace";
      ctx.fillText("VERIFIED 8 PALLETS MISSING  -  OCT 9, 2025", 0, 22);
      ctx.restore();

      const bytes = await canvasToBytes(canvas, "image/jpeg", 0.9);
      if (bytes && bytes.byteLength > 0) return bytes;
    }
  }
  return decodeBase64(FALLBACK_JPEG_BASE64);
}

// ---------------------------------------------------------------------------
// Exhibit 5: VP_Operations_Email_Thread.pdf (2-page email correspondence)
// ---------------------------------------------------------------------------
async function createEmailThreadPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const courier = await doc.embedFont(StandardFonts.Courier);

  const navy = rgb(0.08, 0.13, 0.22);
  const ink = rgb(0.15, 0.17, 0.22);
  const muted = rgb(0.42, 0.46, 0.54);
  const rule = rgb(0.8, 0.83, 0.88);
  const tint = rgb(0.96, 0.97, 0.99);

  const drawEmailHeader = (
    page: ReturnType<PDFDocument["addPage"]>,
    yTop: number,
    meta: { from: string; to: string; date: string; subject: string },
  ): number => {
    page.drawRectangle({
      x: 56,
      y: yTop - 74,
      width: 500,
      height: 74,
      color: tint,
      borderColor: rule,
      borderWidth: 0.7,
    });
    page.drawText(`From:    ${meta.from}`, { x: 68, y: yTop - 18, size: 9, font: helvBold, color: navy });
    page.drawText(`To:      ${meta.to}`, { x: 68, y: yTop - 34, size: 9, font: helv, color: ink });
    page.drawText(`Date:    ${meta.date}`, { x: 68, y: yTop - 50, size: 9, font: helv, color: muted });
    page.drawText(`Subject: ${meta.subject}`, { x: 68, y: yTop - 66, size: 9, font: helvBold, color: ink });
    return yTop - 94;
  };

  // Page 1
  const p1 = doc.addPage([612, 792]);
  p1.drawText("ELECTRONIC MAIL CORRESPONDENCE RECORD", {
    x: 56,
    y: 736,
    size: 13,
    font: helvBold,
    color: navy,
  });
  p1.drawText("Thread ID: MSG-2025-10-ACME-441  |  Exported from Client Mail Archive", {
    x: 56,
    y: 720,
    size: 8.5,
    font: courier,
    color: muted,
  });
  p1.drawLine({ start: { x: 56, y: 710 }, end: { x: 556, y: 710 }, thickness: 1, color: navy });

  let y = drawEmailHeader(p1, 692, {
    from: "Marcus Chen <m.chen@acmelogistics.example> (VP of Operations)",
    to: "Daniel Smith <d.smith@pacificridgesupply.example>",
    date: "Saturday, October 11, 2025 10:18 AM PDT",
    subject: "Re: URGENT - Invoice #INV-2025-8841 Overcharge & Missing Pallets",
  });

  const msg1 = [
    "Dan,",
    "",
    "I pulled the billing audit log this morning with our ERP team and confirmed what you flagged.",
    "During our September 18 billing platform migration, your account (PAC-RIDGE-0819) was",
    "inadvertently reassigned from the Tier-1 MSA Schedule A table to our default spot-market",
    "Tier-3 rate table, which also removed the 4.5% fuel surcharge cap.",
    "",
    "That is why Invoice #INV-2025-8841 printed at $26,800 instead of the $14,250 contractual",
    "ceiling under Section 4.2. I have asked Finance to freeze collection on that invoice while we",
    "prepare a credit memo for the $12,550 discrepancy.",
    "",
    "Regarding the eight pallets missing from Receipt #WH-9042 on October 9, Oakland Bay 4",
    "dispatch confirmed they were mis-staged during the night shift. I am still tracking down",
    "whether they were loaded onto an outbound Sacramento trailer by mistake.",
    "",
    "Best,",
    "Marcus Chen",
    "Vice President of Operations, Acme Logistics, Inc.",
  ];

  for (const line of msg1) {
    if (line) {
      p1.drawText(line, { x: 64, y, size: 10, font: helv, color: ink });
    }
    y -= 15;
  }

  p1.drawText("Page 1 of 2  -  Email Correspondence Thread (M. Chen / D. Smith)", {
    x: 56,
    y: 44,
    size: 8.5,
    font: helv,
    color: muted,
  });

  // Page 2: Earlier message in chain
  const p2 = doc.addPage([612, 792]);
  p2.drawText("ELECTRONIC MAIL CORRESPONDENCE RECORD (CONTINUED)", {
    x: 56,
    y: 736,
    size: 12,
    font: helvBold,
    color: navy,
  });
  p2.drawLine({ start: { x: 56, y: 724 }, end: { x: 556, y: 724 }, thickness: 0.8, color: rule });

  y = drawEmailHeader(p2, 704, {
    from: "Daniel Smith <d.smith@pacificridgesupply.example>",
    to: "Marcus Chen <m.chen@acmelogistics.example>",
    date: "Friday, October 10, 2025 4:52 PM PDT",
    subject: "URGENT - Invoice #INV-2025-8841 Overcharge & Missing Pallets",
  });

  const msg2 = [
    "Marcus,",
    "",
    "We have two serious issues that need immediate executive attention:",
    "",
    "1. Invoice #INV-2025-8841 billed us $26,800.00 for September -- $12,550.00 above our",
    "   express $14,250.00 monthly cap in Section 4.2 and Schedule A of the MSA. I attached",
    "   a screenshot from your billing portal showing the unapproved Tier-3 storage rate and",
    "   24% fuel surcharge.",
    "",
    "2. Yesterday's delivery (Receipt #WH-9042) arrived 8 pallets short (34 received vs. 42",
    "   manifested). Your driver signed the dock receipt acknowledging the shortage. Those",
    "   8 pallets contain commercial valves needed for our Monday hospital installation.",
    "",
    "Please confirm in writing by Monday morning that Acme will issue a corrected invoice and",
    "locate or reimburse the 8 missing pallets immediately.",
    "",
    "Regards,",
    "Daniel Smith",
    "Principal, Pacific Ridge Supply Co.",
  ];

  for (const line of msg2) {
    if (line) {
      p2.drawText(line, { x: 64, y, size: 10, font: helv, color: ink });
    }
    y -= 15;
  }

  p2.drawText("Page 2 of 2  -  Email Correspondence Thread (M. Chen / D. Smith)", {
    x: 56,
    y: 44,
    size: 8.5,
    font: helv,
    color: muted,
  });

  return doc.save();
}

/**
 * Generates 5 realistic, court-credible exhibits purely in memory
 * (works in both Browser and Node/Vitest environments).
 */
export async function generateSampleExhibits(): Promise<ExhibitItem[]> {
  const [msaPdf, portalPng, demandPdf, receiptJpg, emailPdf] =
    await Promise.all([
      createMasterServicesAgreementPdf(),
      createBillingPortalScreenshotPng(),
      createDemandLetterPdf(),
      createWarehouseReceiptJpg(),
      createEmailThreadPdf(),
    ]);

  const exhibits = await Promise.all([
    inspectFileBytes({
      fileName: "Master_Services_Agreement_2024.pdf",
      title: "Master Services Agreement (2024) & Schedule A Fee Table",
      bytes: msaPdf,
      mimeType: "application/pdf",
    }),
    inspectFileBytes({
      fileName: "Billing_Portal_Overcharge_Screenshot.png",
      title: "Acme Billing Portal Overcharge Screenshot (INV-2025-8841)",
      bytes: portalPng,
      mimeType: "image/png",
      thumbnailUrl: createBlobThumbnail(portalPng, "image/png"),
    }),
    inspectFileBytes({
      fileName: "Demand_Letter_and_Cure_Notice.pdf",
      title: "Notice of Material Breach & 15-Day Cure Demand Letter",
      bytes: demandPdf,
      mimeType: "application/pdf",
    }),
    inspectFileBytes({
      fileName: "Warehouse_Inspection_Receipt_Photo.jpg",
      title: "Signed Warehouse Inspection Receipt #WH-9042 (Short Shipment)",
      bytes: receiptJpg,
      mimeType: "image/jpeg",
      thumbnailUrl: createBlobThumbnail(receiptJpg, "image/jpeg"),
    }),
    inspectFileBytes({
      fileName: "VP_Operations_Email_Thread.pdf",
      title: "Email Thread with VP Operations Acknowledging Rate-Table Error",
      bytes: emailPdf,
      mimeType: "application/pdf",
    }),
  ]);

  return exhibits;
}
