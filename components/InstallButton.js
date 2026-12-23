"use client";
import { useEffect, useState } from "react";
export default function InstallButton() {
  const [prompt, setPrompt] = useState(null);
  const [showHelp, setShowHelp] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(display-mode: standalone)").matches) setInstalled(true);
    const onPrompt = (e) => { e.preventDefault(); setPrompt(e); };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  if (installed) return null;
  async function install() {
    if (prompt) { prompt.prompt(); const choice = await prompt.userChoice; if (choice.outcome === "accepted") setInstalled(true); setPrompt(null); }
    else setShowHelp(true);
  }
  const isIOS = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
  return (
    <>
      <button className="install-btn install-top" onClick={install}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></svg>
        Instalar aplicativo
      </button>
      {showHelp && (
        <div className="modal-bg" onClick={() => setShowHelp(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Instalar o Sistema GEMP</h3>
            {isIOS ? (
              <p>No iPhone/iPad: toque em <b>Compartilhar</b> no Safari e depois em <b>“Adicionar à Tela de Início”</b>.</p>
            ) : (
              <p>No computador (Chrome/Edge) ou Android: abra o menu do navegador (três pontinhos) e escolha <b>“Instalar aplicativo”</b> ou <b>“Adicionar à tela inicial”</b>.</p>
            )}
            <button className="btn" onClick={() => setShowHelp(false)}>Entendi</button>
          </div>
        </div>
      )}
    </>
  );
}
