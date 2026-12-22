import { parse, serialize } from 'parse5';

export function isStaticPublicDocument(path) {
  return path === '/' || /^\/(?:guides(?:\/[^/]+)?|pricing|terms|privacy|refund|legal)$/.test(path);
}

/** Remove the SPA execution graph from a trusted Vite HTML template. */
export function publicDocumentTemplate(template, metadata) {
  const document = parse(template);
  const visit = node => {
    if (!node.childNodes) return;
    node.childNodes = node.childNodes.filter(child => {
      if (child.tagName === 'script') return false;
      if (child.tagName !== 'link') return true;
      const attrs = Object.fromEntries(child.attrs.map(attr => [attr.name, attr.value]));
      return attrs.rel !== 'modulepreload' && !(attrs.rel === 'preload' && attrs.as === 'script');
    });
    if (metadata) {
      const attrs = Object.fromEntries((node.attrs ?? []).map(attr => [attr.name, attr.value]));
      const set = (name, value) => {
        const attr = node.attrs.find(item => item.name === name);
        if (attr) attr.value = value;
        else node.attrs.push({ name, value });
      };
      if (node.tagName === 'html') set('lang', metadata.locale);
      if (node.tagName === 'title') node.childNodes = [{ nodeName: '#text', value: metadata.title, parentNode: node }];
      if (node.tagName === 'meta') {
        const key = attrs.name ?? attrs.property;
        if (['description', 'og:description'].includes(key)) set('content', metadata.description);
        if (key === 'og:title') set('content', metadata.title);
        if (key === 'og:url') set('content', metadata.canonical);
        if (key === 'og:locale') set('content', metadata.locale === 'ja' ? 'ja_JP' : 'en_US');
        if (key === 'og:locale:alternate') set('content', metadata.locale === 'ja' ? 'en_US' : 'ja_JP');
      }
      if (node.tagName === 'link' && attrs.rel === 'canonical') set('href', metadata.canonical);
      if (node.tagName === 'link' && attrs.rel === 'alternate') {
        const alternate = metadata.alternates.find(item => item.lang === attrs.hreflang);
        if (alternate) set('href', alternate.href);
      }
    }
    node.childNodes.forEach(visit);
  };
  visit(document);
  return serialize(document);
}

/** Remove only the template fallback, before inserting the page's own noscript UI. */
export function prerenderDocument(template, body, pricing = false) {
  return template.replace(/\s*<noscript>[\s\S]*?<\/noscript>/, '')
    .replace('<div id="root"></div>', () => `<div id="root">${pricing ? '<!--videoq:pricing-->' : ''}${body}${pricing ? '<!--/videoq:pricing-->' : ''}</div>`);
}
