// Pombinha dos Mensageiros da Paz (recriada em SVG a partir do logo do
// TELÃO GEMP ATUAL): corpo amarelo, asa azul royal, ramo verde no bico.
export default function Dove({ size = 48, className = "" }) {
  return (
    <svg
      className={className}
      width={size}
      height={size * 0.82}
      viewBox="0 0 122 100"
      role="img"
      aria-label="Pombinha dos Mensageiros da Paz"
      style={{ flex: "0 0 auto", display: "block" }}
    >
      {/* asa de trás (azul) */}
      <path
        d="M54 52 C50 34 45 18 35 5 C41 6 45 10 47 15 C49 8 53 4 58 2 C61 18 63 36 65 50 C61 54 57 55 54 52 Z"
        fill="#0038d0" stroke="#ffffff" strokeWidth="2.4" strokeLinejoin="round"
      />
      {/* cauda + corpo + asa da frente (amarelo) */}
      <path
        d="M30 46 C38 38 52 36 64 40 C74 26 86 14 98 6 C104 22 102 38 94 50 C102 52 110 56 117 62 C105 68 93 68 84 65 C74 77 56 82 42 76 C30 71 24 58 30 46 Z"
        fill="#ffe600" stroke="#ffffff" strokeWidth="2.4" strokeLinejoin="round"
      />
      {/* cabeça */}
      <circle cx="30" cy="48" r="11" fill="#ffe600" stroke="#ffffff" strokeWidth="2.4" />
      {/* bico */}
      <path d="M21 46 L8 50 L21 54 Z" fill="#f5b301" stroke="#ffffff" strokeWidth="1.6" strokeLinejoin="round" />
      {/* olho */}
      <circle cx="28" cy="45" r="2" fill="#0b2a5b" />
      {/* ramo verde */}
      <path d="M12 49 C26 56 40 68 48 86" fill="none" stroke="#00a651" strokeWidth="3.4" strokeLinecap="round" />
      <ellipse cx="30" cy="66" rx="7" ry="11" transform="rotate(28 30 66)" fill="#2ecc40" stroke="#ffffff" strokeWidth="1.8" />
      <ellipse cx="52" cy="66" rx="11" ry="6.5" transform="rotate(-14 52 66)" fill="#2ecc40" stroke="#ffffff" strokeWidth="1.8" />
      <ellipse cx="50" cy="88" rx="6.5" ry="10" transform="rotate(18 50 88)" fill="#2ecc40" stroke="#ffffff" strokeWidth="1.8" />
    </svg>
  );
}
