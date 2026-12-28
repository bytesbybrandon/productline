// eventline's rule for a file's name (site/app/zip.js): letters of any language stay, and what a file system refuses changes.
export function fileBase(name) {
  const base = String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 100) || 'project';
  return /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(base) ? `${base}_` : base;
}
