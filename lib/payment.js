import QRCode from "qrcode";
import { pixPayload } from "./pix";
export async function pixFor(settings, amount, txid) {
  if (!settings?.pixKey || !amount || Number(amount) <= 0) return null;
  const payload = pixPayload({ key: settings.pixKey, name: settings.pixName, city: settings.pixCity, amount, txid });
  if (!payload) return null;
  const qr = await QRCode.toDataURL(payload, { width: 320, margin: 1 });
  return { payload, qr };
}
