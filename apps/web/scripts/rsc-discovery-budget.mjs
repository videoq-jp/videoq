import { parse } from 'parse5';

// Mirror the framework's rendered-link discovery inputs, including ancestor paths
// handled by its manifest endpoint. Do not silently omit forms or external code.
export function automaticDiscoveryPaths(html, pathname = '/') {
  const paths = new Set();
  const visit = node => {
    const attrs = Object.fromEntries((node.attrs ?? []).map(a => [a.name, a.value]));
    if (['a', 'form'].includes(node.tagName) && attrs['data-discover'] === 'true') {
      const url = new URL(node.tagName === 'a' ? attrs.href : attrs.action ?? pathname, `https://build.invalid${pathname}`);
      if (url.origin !== 'https://build.invalid') throw new Error('Unaccounted external route discovery');
      paths.add(url.pathname);
    }
    (node.childNodes ?? []).forEach(visit);
  };
  visit(parse(html));
  return [...paths].sort();
}

// Build accounting only: resolve emitted Flight import records using Vite's own
// client-reference asset manifest. No application data is decoded or executed.
export function discoveryJavascript(flight, clientReferenceDeps) {
  const files = new Set();
  let imports = 0;
  for (const line of flight.split('\n')) {
    const match = line.match(/^[0-9a-f]+:I(\[.*)$/);
    if (!match) continue;
    imports++;
    const [id] = JSON.parse(match[1]);
    const deps = clientReferenceDeps[id];
    if (!deps || !Array.isArray(deps.js)) throw new Error(`Unaccounted discovery client reference: ${id}`);
    for (const source of deps.js) {
      if (!source.startsWith('/assets/') || !source.endsWith('.js')) throw new Error(`Unaccounted discovery asset: ${source}`);
      files.add(source.slice(1));
    }
  }
  if (!imports) throw new Error('Missing discovery import records');
  return [...files].sort();
}
