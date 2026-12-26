// Nagłówki bezpieczeństwa dla każdej odpowiedzi, stron i API.
//
// Do tej pory nie było żadnego, więc stronę dało się osadzić w ramce na obcej
// witrynie i podsunąć kierownikowi przycisk „Zatwierdź” pod niewinnym
// kliknięciem (clickjacking). frame-ancestors w CSP to właściwa obrona,
// X-Frame-Options jest dla starszych przeglądarek.
//
// Pełnego CSP (script-src) tu NIE MA: _document.js wstrzykuje inline
// THEME_SCRIPT, który trzeba by najpierw objąć hashem. To osobny temat.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Adresy zawierają identyfikatory pracowników i filtry raportów. Nie mają
  // wychodzić do obcych serwisów w nagłówku Referer.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // HSTS tylko na produkcji. Lokalnie `next dev` chodzi po http, a przeglądarka
  // zapamiętałaby wymuszenie https dla localhost na rok.
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
    : []),
];

module.exports = {
  reactStrictMode: true,
  // Bez "X-Powered-By: Next.js": nie ma powodu podpowiadać, na czym stoi aplikacja.
  poweredByHeader: false,
  // Aplikacja nie używa next/image, więc optymalizator /_next/image jest wyłączony:
  // w poprzednich wersjach Next miał podatności, a tu byłby tylko zbędnym adresem.
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  i18n: {
    locales: ["pl"],
    defaultLocale: "pl",
  },
  // better-sqlite3 to moduł natywny, a exceljs ma ponad 20 MB kodu. Żadnego nie
  // pakujemy do bundla serwerowego, oba są wczytywane w runtime z node_modules.
  serverExternalPackages: ["better-sqlite3", "exceljs"],
};
