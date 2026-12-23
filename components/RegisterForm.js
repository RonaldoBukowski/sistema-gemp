"use client";
import { useState } from "react";
export default function RegisterForm({ event }) {
  const [form, setForm] = useState({ name: "", whatsapp: "", email: "", paymentMethod: "pix" });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const soldOut = event.spotsLeft !== null && event.spotsLeft <= 0;
  async function submit(e) {
    e.preventDefault(); setError(""); setSending(true);
    const token = localStorage.getItem("gemp-member-token") || undefined;
    const res = await fetch("/api/register", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: event.id, ...form, memberToken: token }) });
    const data = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) { setError(data.error || "Erro ao inscrever."); return; }
    window.location.href = `/inscricao/${data.code}`;
  }
  if (soldOut) return <div className="error">Vagas esgotadas para este evento. Procure a secretaria para lista de espera.</div>;
  return (
    <form onSubmit={submit}>
      <h3>Inscrição</h3>
      {error && <div className="error">{error}</div>}
      <label>Nome completo<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Seu nome" /></label>
      <label>WhatsApp (com DDD)<input required inputMode="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="51 99999-9999" /></label>
      <label>E-mail (opcional)<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="voce@email.com" /></label>
      {event.price > 0 && (
        <label>Forma de pagamento
          <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
            <option value="pix">Pix (QR Code na próxima tela)</option>
            <option value="local">Pagar no local / secretaria</option>
          </select>
        </label>
      )}
      <button className="btn" disabled={sending}>{sending ? "Enviando…" : "Confirmar inscrição"}</button>
    </form>
  );
}
