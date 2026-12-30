export const ICON_PATHS: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/>',
  building:
    '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h2m2 0h2M9 11h2m2 0h2M9 15h2m2 0h2M10 21v-3h4v3"/>',
  grid: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M3 10h18M9 4v12M15 4v12M8 20h8M12 16v4"/>',
  layers:
    '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
  battery:
    '<rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 10.5v3M7 10v4M11 10v4M15 10v4"/>',
  wrench:
    '<path d="M14.7 6.3a4 4 0 0 0 5 5L11 20l-4-4 8.7-8.7a4 4 0 0 0-1-1Z"/><path d="m16.5 4.5 3 3"/>',
  'file-check':
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>',
  clipboard:
    '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5h6V2.5H9v2ZM9 10h6M9 14h6M9 18h4"/>',
  activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  'shield-check':
    '<path d="M12 3 4 6.5v5.5c0 4.5 3.4 8.1 8 9 4.6-.9 8-4.5 8-9V6.5L12 3Z"/><path d="m9 12 2 2 4-4"/>',
  droplets:
    '<path d="M12 3s-6 6.5-6 10.5a6 6 0 0 0 12 0C18 9.5 12 3 12 3Z"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  phone:
    '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  'map-pin':
    '<path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  'arrow-down': '<path d="M12 5v14m-6-6 6 6 6-6"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  whatsapp:
    '<path d="M3 21l1.6-5.2A9 9 0 1 1 8.2 19.4L3 21Z"/><path d="M9.4 9.2c-.3.5-.3 1.4.4 2.6.8 1.3 2.1 2.4 3.4 2.9 1.1.4 1.8.2 2.2-.3l.5-.7c.2-.3.1-.7-.2-.9l-1.5-.9c-.3-.2-.7-.1-.9.2l-.4.5c-.2.2-.5.2-.8.1-.9-.4-2-1.4-2.5-2.3-.1-.3-.1-.6.1-.8l.4-.4c.2-.2.3-.6.1-.9l-.8-1.5c-.2-.3-.6-.4-.9-.2l-.7.5Z"/>',
  facebook:
    '<path d="M14 9h3V5h-3a4 4 0 0 0-4 4v3H7v4h3v5h4v-5h3l1-4h-4V9Z"/>',
  instagram:
    '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/>',
  youtube:
    '<rect x="2.5" y="5.5" width="19" height="13" rx="3.5"/><path d="m10 9.2 5 2.8-5 2.8V9.2Z" fill="currentColor" stroke="none"/>',
};

export function getIconSvg(name: string, className = 'icon', size = 20): string {
  const safeKey = Object.hasOwn(ICON_PATHS, name) ? name : 'sun';
  const paths = ICON_PATHS[safeKey];
  const safeClass = className.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim() || 'icon';
  const safeSize = Number.isFinite(size) ? Math.max(8, Math.min(128, Math.round(size))) : 20;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${safeSize}" height="${safeSize}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="${safeClass}" aria-hidden="true">${paths}</svg>`;
}
