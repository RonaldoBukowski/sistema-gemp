"use client";
import { useState } from "react";
export default function PixBox({ pix, amountLabel }) {
  const [copied, setCopied] = useState(false);
  if (!pix) return null;
  async function copy() {
    try { await navigator.clipboard.writeText(pix.payload); setCopied(true); } catch {}
  }
  return (
    <div className="pixbox">
      <p><b>Pague {amountLabel} via Pix</b></p>
      <img src={pix.qr} alt="QR Code Pix" />
      <p className="small">Aponte a câmera do aplicativo do seu banco ou use o copia-e-cola:</p>
      <textarea className="payload" readOnly rows={3} value={pix.payload} onFocus={(e) => e.target.select()} />
      <button className="btn" onClick={copy}>{copied ? "✓ Copiado!" : "Copiar código Pix"}</button>
      <p className="small">Após pagar, guarde o comprovante. A confirmação é feita pela secretaria/tesouraria.</p>
    </div>
  );
}
