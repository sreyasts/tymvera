import React from "react";

// Each glyph has a continuous outline and an optional translucent inner facet.
const glyphs = {
  plus: ["M12 5v14M5 12h14"],
  check: ["m5 12 4.5 4.5L19 7"],
  left: ["m14.5 6-6 6 6 6"],
  right: ["m9.5 6 6 6-6 6"],
  calendar: ["M7 3v4m10-4v4M3 10h18M8 5h8q5 0 5 5v6q0 5-5 5H8q-5 0-5-5v-6q0-5 5-5Z M8 14h2m4 0h2m-8 3h2", "M3 10q0-5 5-5h8q5 0 5 5Z"],
  chart: ["M5 17v-4m7 4V6m7 11V10M3 21h18", "M3 11h4v8H3zM10 4h4v15h-4zM17 8h4v11h-4z"],
  user: ["M16.2 7.3a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 1 1 8.4 0ZM4 19c0-3.5 4-5 8-5s8 1.5 8 5c0 3-16 3-16 0Z", "M4 19c0-3.5 4-5 8-5s8 1.5 8 5c0 3-16 3-16 0Z"],
  edit: ["m14 6 4 4M4 20l4.5-1L20 7.5a2.85 2.85 0 0 0-4-4L4.5 15Z", "m4 20 .5-5L16 3.5l4 4L8.5 19Z"],
  close: ["m6 6 12 12M6 18 18 6"],
  repeat: ["m17 2 4 4-4 4M3 11V9q0-3 3-3h15M7 22l-4-4 4-4m14-1v2q0 3-3 3H3"],
  download: ["M12 3v12m-5-5 5 5 5-5M4 15v3q0 3 3 3h10q3 0 3-3v-3"],
  cloud: ["M7 18a5 5 0 1 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1-1 8H7Z", "M7 18a5 5 0 1 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1-1 8Z"],
  dark: ["M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z", "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"],
  light: ["M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5", "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z"],
  system: ["M6 4h12q3 0 3 3v7q0 3-3 3H6q-3 0-3-3V7q0-3 3-3ZM12 17v3m-4 0h8","M12 4h6q3 0 3 3v7q0 3-3 3h-6Z"],
  layers: ["m12 3 10 5-10 5L2 8Zm-9 9 9 4.5 9-4.5M3 16l9 5 9-5","m12 3 10 5-10 5L2 8Z"],
  clock: ["M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2","M12 3a9 9 0 0 1 7.5 14L12 12Z"],
  bell: ["M6 10a6 6 0 0 1 12 0c0 5 3 5 2 7H4c-1-2 2-2 2-7Zm4 10q2 2 4 0M12 3v1","M6 10a6 6 0 0 1 12 0c0 5 3 5 2 7H4c-1-2 2-2 2-7Z"],
};

export default function Icon({ name, size = 21 }) {
  const [line, facet] = glyphs[name];
  return (
    <svg className="glyph" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true">
      {facet && <path fill="currentColor" fillOpacity=".2" stroke="none" d={facet} />}
      <path d={line} />
    </svg>
  );
}
