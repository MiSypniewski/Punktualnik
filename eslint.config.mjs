import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const config = [
  { ignores: [".next/**", "node_modules/**", "public/**"] },
  ...nextCoreWebVitals,
  {
    rules: {
      // Reguły pod React Compiler, którego projekt nie używa. Zgłaszają działające
      // wzorce (np. odczyt localStorage w useEffect), a nie błędy.
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      // Każde `window.location.href` to pobranie pliku z /api/report. Musi być
      // zwykłą nawigacją, żeby zadziałał nagłówek Content-Disposition.
      "@next/next/no-location-assign-relative-destination": "off",
    },
  },
];

export default config;
