import { renderToStaticMarkup } from 'react-dom/server';
import LegalPage, { LegalLinks } from './game/LegalPages';
import HowToPlayCopy from './game/HowToPlayCopy';
import { PublicHome } from './game/PublicContent';
export { GAME_DESCRIPTION, PUBLIC_PAGES, SITE_NAME, SITE_URL, renderSeoHead } from './game/seo';
export { formatEventStart } from './game/event-time';

// Build only informational content. Never mount the game, read browser storage,
// contact the backend, or freeze a live timer into a crawlable HTML response.
export function renderPublicPage(pathname: string, base: '/' | '/_') {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return renderToStaticMarkup(<PublicHome preview={base === '/_'} />);
  if (path === '/how-to-play') return renderToStaticMarkup(<div className="game-app"><main className="panel how-to-play">
    <a className="back" href="/">Home</a><h1>How to play</h1><HowToPlayCopy /><LegalLinks />
  </main></div>);
  if (path === '/privacy-policy') return renderToStaticMarkup(<LegalPage document="privacy" />);
  if (path === '/terms-of-service') return renderToStaticMarkup(<LegalPage document="terms" />);
  return '';
}
