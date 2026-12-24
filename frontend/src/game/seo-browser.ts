import { pageMetadata, structuredData } from './seo';

// Keep metadata accurate when React Router navigates without a new HTML request.
export function updatePageMetadata(pathname: string, base: '/' | '/_') {
  const meta = pageMetadata(pathname, base);
  document.title = meta.title;
  const setMeta = (selector: string, attribute: string, name: string, content: string) => {
    let element = document.head.querySelector<HTMLMetaElement>(selector);
    if (!element) { element = document.createElement('meta'); element.setAttribute(attribute, name); document.head.append(element); }
    element.content = content;
  };
  setMeta('meta[name="description"]', 'name', 'description', meta.description);
  setMeta('meta[name="robots"]', 'name', 'robots', meta.robots);
  setMeta('meta[property="og:title"]', 'property', 'og:title', meta.title);
  setMeta('meta[property="og:description"]', 'property', 'og:description', meta.description);
  setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
  setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);
  document.head.querySelector('link[rel="canonical"]')?.remove();
  document.head.querySelector('meta[property="og:url"]')?.remove();
  document.getElementById('site-structured-data')?.remove();
  if (meta.canonical) {
    const link = document.createElement('link'); link.rel = 'canonical'; link.href = meta.canonical; document.head.append(link);
    setMeta('meta[property="og:url"]', 'property', 'og:url', meta.canonical);
    const data = structuredData(pathname);
    if (data) { const script = document.createElement('script'); script.id = 'site-structured-data'; script.type = 'application/ld+json'; script.textContent = JSON.stringify(data); document.head.append(script); }
  }
}
