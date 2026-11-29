/** Debug: puts a tried stylesheet on a page in place of the built one (`theme`, `icons`); null gives that one back. */
export function wear(doc: Document, name: string, css: string | null): void {
  const built = [...doc.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].find((l) => new RegExp(`/${name}(-[A-Z0-9]+)?\\.css`, 'i').test(l.href));
  if (built) built.disabled = css !== null;
  doc.getElementById(`lab-${name}`)?.remove();
  if (css !== null) doc.head.append(Object.assign(doc.createElement('style'), { id: `lab-${name}`, textContent: css }));
  // Each page (the preview frame too) has its own painters.
  (doc.defaultView as (Window & { denderaLook?: () => void }) | null)?.denderaLook?.();
}

/** What is being tried on this page, if anything. */
export const worn = (name: string) => document.getElementById(`lab-${name}`)?.textContent ?? null;
