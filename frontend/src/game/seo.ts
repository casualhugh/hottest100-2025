// Match the host currently used by the production domain redirect.
export const SITE_URL = 'https://www.hottest100game.com';
export const SITE_NAME = 'Hottest 100 The Game';
// Use the existing square PNG logo for link thumbnails across sharing apps.
export const SHARE_IMAGE = { url: `${SITE_URL}/icon.png`, width: 512, height: 512, alt: 'Hottest 100 The Game logo: two red bottles clinking' };
export const GAME_DESCRIPTION = "Play a Hottest 100 drinking game with your mates. Host a party, add your votes and follow live song rules and personal challenges on your phone or TV.";

export const PUBLIC_PAGES = {
  '/': { title: 'Hottest 100 Drinking Game | Hottest 100 The Game', description: GAME_DESCRIPTION },
  '/how-to-play': {
    title: 'How to Play the Hottest 100 Drinking Game | Hottest 100 The Game',
    description: 'Learn how to play this triple j drinking game: host a Hottest 100 party, join by code or QR, add your votes and follow song rules and personal challenges.',
  },
  '/privacy-policy': { title: 'Privacy policy | Hottest 100 The Game', description: 'How Hottest 100 The Game handles sign-in details, guest play, votes, screenshot imports and game information.' },
  '/terms-of-service': { title: 'Terms of service | Hottest 100 The Game', description: 'Terms for using Hottest 100 The Game, an independent fan-made party game for the triple j countdown.' },
} as const;

export type PublicPath = keyof typeof PUBLIC_PAGES;
export function pageMetadata(pathname: string, base: '/' | '/_') {
  const path = pathname.replace(/\/+$/, '') || '/';
  const page = Object.prototype.hasOwnProperty.call(PUBLIC_PAGES, path) ? PUBLIC_PAGES[path as PublicPath] : undefined;
  return {
    title: page?.title || SITE_NAME,
    description: page?.description || GAME_DESCRIPTION,
    canonical: page ? `${SITE_URL}${path === '/' ? '/' : path}` : undefined,
    robots: base === '/_' || !page ? 'noindex, nofollow' : 'index, follow, max-image-preview:large',
  };
}

export function structuredData(pathname: string) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path !== '/' && path !== '/how-to-play') return undefined;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: SITE_NAME, alternateName: 'Hottest 100 Drinking Game', inLanguage: 'en-AU' },
      { '@type': 'WebPage', '@id': `${SITE_URL}${path}#webpage`, url: `${SITE_URL}${path}`, name: PUBLIC_PAGES[path].title, description: PUBLIC_PAGES[path].description, isPartOf: { '@id': `${SITE_URL}/#website` }, about: { '@id': `${SITE_URL}/#game` }, inLanguage: 'en-AU' },
      { '@type': 'WebApplication', '@id': `${SITE_URL}/#game`, name: SITE_NAME, url: `${SITE_URL}/`, description: GAME_DESCRIPTION, applicationCategory: 'GameApplication', operatingSystem: 'Web browser', browserRequirements: 'JavaScript is required to play the interactive game.', inLanguage: 'en-AU', featureList: ['Party joining by code or QR', 'Top 10 vote selections', 'Live song rules', 'Personal vote challenges', 'Countdown challenges', 'TV display mode', 'Standalone drinking rules'] },
    ],
  };
}

function escapeAttribute(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderSeoHead(pathname: string, base: '/' | '/_') {
  const meta = pageMetadata(pathname, base);
  const data = meta.canonical && structuredData(pathname);
  return [
    `<title>${escapeAttribute(meta.title)}</title>`,
    `<meta name="description" content="${escapeAttribute(meta.description)}" />`,
    `<meta name="robots" content="${meta.robots}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="en_AU" />`,
    `<meta property="og:title" content="${escapeAttribute(meta.title)}" />`,
    `<meta property="og:description" content="${escapeAttribute(meta.description)}" />`,
    `<meta property="og:image" content="${SHARE_IMAGE.url}" />`,
    `<meta property="og:image:secure_url" content="${SHARE_IMAGE.url}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="${SHARE_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${SHARE_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${escapeAttribute(SHARE_IMAGE.alt)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${escapeAttribute(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttribute(meta.description)}" />`,
    `<meta name="twitter:image" content="${SHARE_IMAGE.url}" />`,
    `<meta name="twitter:image:alt" content="${escapeAttribute(SHARE_IMAGE.alt)}" />`,
    ...(meta.canonical ? [`<link rel="canonical" href="${meta.canonical}" />`, `<meta property="og:url" content="${meta.canonical}" />`] : []),
    ...(data ? [`<script id="site-structured-data" type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`] : []),
  ].join('\n    ');
}

