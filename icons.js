// 직접 그린 아이콘 (SVG)
const svg = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  dash: svg('<path d="M13 4l8 8-8 8"/><path d="M7 7l5 5-5 5"/><path d="M2 9v6"/>'),
  shield: svg('<path d="M12 2.5l8 3v6c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10v-6z"/><path d="M12 7v9"/>'),
  scan: svg('<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6.5-6.5"/>'),
  heal: svg('<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>'),
  fire: svg('<path d="M12 3c2.2 2.2 3 4.6 3 7v7H9v-7c0-2.4.8-4.8 3-7z"/><path d="M9 20.5h6"/>'),
  aim: svg('<circle cx="12" cy="12" r="8"/><path d="M12 1.5v6M12 16.500v6M1.500 12h6M16.500 12h6"/>'),
  jump: svg('<path d="M5 11l7-7 7 7"/><path d="M5 18l7-7 7 7"/>'),
  crouch: svg('<path d="M5 6l7 7 7-7"/><path d="M5 19h14"/>'),
  reload: svg('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 3v5h-5"/>'),
  pad: svg('<path d="M3 15l9-4 9 4-9 4z"/><path d="M12 8V2M8.500 5.500L12 2l3.500 3.500"/>'),
  rage: svg('<path d="M12 2.500c1 4-5 6-5 11.500a5 6.500 0 0 0 10 0c0-2.500-1.200-4-2.500-5 0 2-1 3-2 3 1.500-3.500.500-7.500-.500-9.500z"/>'),
  mirror: svg('<path d="M15 3l4 4v10l-4 4z"/><path d="M2 8l8 4-8 4"/><path d="M5 17.500L3 16l2.500-.500"/>'),
  ghost: svg('<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.500-2-2 2-2.500-2-2.500 2-2-2z"/><path d="M9.500 11v.500M14.500 11v.500"/>'),
  rewind: svg('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 3v5h5"/><path d="M12 8v4.5l3 2"/>'),
  wave: svg('<circle cx="12" cy="12" r="2.5"/><path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M3.8 4a11.5 11.5 0 0 0 0 16M20.2 4a11.5 11.5 0 0 1 0 16"/>'),
  hook: svg('<path d="M20 4l-8 8"/><path d="M14 4h6v6"/><path d="M12 12a4.500 4.500 0 1 1-6.500-.500"/>'),
  slide: svg('<circle cx="7" cy="6" r="2.500"/><path d="M8 10l3 5h6l4 4"/><path d="M11 15l-5 2M2 21h20M15 8h7M17 11h5"/>'),
  stand: svg('<circle cx="12" cy="4.500" r="2.500"/><path d="M12 9v7M8 21l4-5 4 5M7 12h10"/>'),
  chat: svg('<path d="M4 4h16v12H10l-5 4v-4H4z"/><path d="M8 10h.5M12 10h.5M16 10h.5"/>'),
  ping: svg('<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  coin: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#ffc22e" stroke="#a96a00" stroke-width="2"/><path d="M8.500 8.500h7v7h-7z" fill="#a96a00"/></svg>',
  logo: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3l25 14.500v29L32 61 7 46.500v-29z" fill="#ffb31f"/><path d="M32 3l25 14.500L32 32 7 17.500z" fill="#ffd36b"/><path d="M32 32v29L7 46.500v-29z" fill="#e8840c"/><circle cx="32" cy="32" r="13" fill="none" stroke="#171a2e" stroke-width="4.500"/><path d="M32 13v11M32 40v11M13 32h11M40 32h11" stroke="#171a2e" stroke-width="4.500"/></svg>',
};
