// Comprovantes de contribuição: guardados de forma privada (Blob
// privado, fora do estado JSON) e só acessíveis pelo Admin autenticado
// ou pelo próprio membro dono. Nunca vão para URL pública.
import crypto from "crypto";
import { get, put, del } from "@vercel/blob";
import { blobConfigured } from "./store.js";

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const ALLOWED = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

// confere tipo pelos bytes iniciais (não confia no nome/MIME enviado)
export function detectReceiptType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return "image/jpeg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return "image/png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  if (buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-")
    return "application/pdf";
  return null;
}

// sem Blob (dev local): guarda em memória do processo, mesmo contrato
const memoryReceipts = globalThis.__gempReceipts || (globalThis.__gempReceipts = new Map());

export async function saveReceipt(chargeId, buffer, contentType) {
  const ext = ALLOWED[contentType] || "bin";
  const path = `sistema-gemp/receipts/${chargeId}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  if (!blobConfigured()) {
    memoryReceipts.set(path, { buffer: Buffer.from(buffer), contentType });
    return path;
  }
  await put(path, buffer, {
    access: "private", addRandomSuffix: false, allowOverwrite: false,
    contentType, cacheControlMaxAge: 60,
  });
  return path;
}

export async function readReceipt(path) {
  if (!path || !String(path).startsWith("sistema-gemp/receipts/")) return null;
  if (!blobConfigured()) return memoryReceipts.get(path) || null;
  try {
    const result = await get(path, { access: "private" });
    if (!result?.stream) return null;
    const buffer = Buffer.from(await new Response(result.stream).arrayBuffer());
    return { buffer, contentType: result.blob?.contentType || "application/octet-stream" };
  } catch {
    return null;
  }
}

export async function deleteReceipt(path) {
  if (!path) return;
  if (!blobConfigured()) { memoryReceipts.delete(path); return; }
  try { await del(path); } catch { /* já removido */ }
}
