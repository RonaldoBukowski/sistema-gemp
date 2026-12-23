// Pix BR Code (EMV) — payload estático com valor
function field(id, value) {
  const v = String(value);
  return id + String(v.length).padStart(2, "0") + v;
}
function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
function normalize(str, max) {
  return (str || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, "").trim().toUpperCase().slice(0, max);
}
export function pixPayload({ key, name, city, amount, txid }) {
  if (!key) return null;
  const gui = field("00", "br.gov.bcb.pix") + field("01", key.trim());
  let payload =
    field("00", "01") +
    field("26", gui) +
    field("52", "0000") +
    field("53", "986");
  if (amount && Number(amount) > 0) payload += field("54", Number(amount).toFixed(2));
  payload +=
    field("58", "BR") +
    field("59", normalize(name || "GEMP", 25) || "GEMP") +
    field("60", normalize(city || "ALVORADA", 15) || "ALVORADA") +
    field("62", field("05", normalize(txid || "***", 25).replace(/ /g, "") || "***")) +
    "6304";
  return payload + crc16(payload);
}
