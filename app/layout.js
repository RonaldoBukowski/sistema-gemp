import "./globals.css";
import InstallButton from "../components/InstallButton";
import BottomNav from "../components/BottomNav";
export const metadata = {
  title: "Sistema GEMP — Grupo Espírita Mensageiros da Paz",
  description: "Calendário de eventos, inscrições, contribuições e avisos do GEMP — Alvorada/RS.",
  manifest: "/manifest.webmanifest?v=2",
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", sizes: "any" },
      { url: "/favicon-32x32.png?v=2", type: "image/png", sizes: "32x32" },
      { url: "/favicon-16x16.png?v=2", type: "image/png", sizes: "16x16" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }],
  },
};
export const viewport = { themeColor: "#06142e", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="topbar"><div className="topbar-in">
          <a className="brand" href="/">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="brand-icon" src="/icons/icon-192.png?v=2" alt="" width={52} height={52} />
            <span><span className="brand-top">Grupo Espírita</span><span className="brand-name">Mensageiros <em>da Paz</em></span></span>
          </a>
          <InstallButton />
        </div></header>
        <main className="wrap">{children}</main>
        <footer className="site-footer">
          <div className="footer-in">
            <div className="footer-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="brand-icon" src="/icons/icon-192.png?v=2" alt="" width={52} height={52} />
              <span>
                <span className="footer-name">GEMP — Grupo Espírita Mensageiros da Paz</span>
                <span className="footer-sub">Alvorada/RS · casa espírita desde 2001</span>
              </span>
            </div>
            <InstallButton />
          </div>
        </footer>
        <BottomNav />
      </body>
    </html>
  );
}
