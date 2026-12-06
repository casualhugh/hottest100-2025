import { useEffect } from 'react';

const contact = 'hughs.clues';
export type LegalDocument = 'privacy' | 'terms';

export function LegalLinks() {
  return <nav className="legal-links" aria-label="Legal information">
    <a href="/privacy-policy">Privacy policy</a>
    <a href="/terms-of-service">Terms of service</a>
  </nav>;
}

export default function LegalPage({ document }: { document: LegalDocument }) {
  const title = document === 'privacy' ? 'Privacy policy' : 'Terms of service';
  useEffect(() => { window.document.title = `${title} | Hottest 100 The Game`; }, [title]);
  return <div className="game-app"><main className="panel legal-page">
    <a className="back" href="/">Home</a>
    <p className="legal-brand">Hottest 100 The Game</p>
    <h1>{title}</h1>
    <p className="muted">Last updated: <time dateTime="2026-12-06">6 December 2026</time></p>
    {document === 'privacy' ? <PrivacyPolicy /> : <TermsOfService />}
    <LegalLinks />
  </main></div>;
}

function Contact() {
  return <a href={`instagram://user?username=${contact}`}>@{contact}</a>;
}

function PrivacyPolicy() {
  return <>
    <p>Hottest 100 The Game at hottest100game.com is an independent fan project operated by Hugh in Australia. This policy explains how the game handles your information. For privacy questions, contact <Contact />.</p>
    <section><h2>Information we handle</h2>
      <ul>
        <li><strong>Sign-in details:</strong> email-code sign-in uses the email address you provide and a temporary one-time code to create or recognise your game account. When you sign in with Google, we receive a provider account identifier, email address and basic profile details such as your name. We do not receive your Google password.</li>
        <li><strong>Game information:</strong> your display name, guest or signed-in account identifier, games you host or join, selected songs, game settings and TV pairing information.</li>
        <li><strong>Feedback:</strong> messages and categories you submit through the report-a-problem form, linked to your game account and app version.</li>
        <li><strong>Rule suggestions:</strong> the song and rule you submit, submission time and review status. Suggestions do not require signing in and are visible to the site operator for review; they are not automatically published.</li>
        <li><strong>Technical information:</strong> hosting and API services may process IP addresses, request times, browser/device information and error or security logs.</li>
      </ul>
      <p>Guest play does not require a social account. It still creates a game identifier and stores the information needed for your participation.</p>
    </section>
    <section><h2>Screenshot imports stay on your device</h2>
      <p>Vote screenshots are read in your browser. The game does not upload the image or raw recognised text to our server. After you review the matches and save, only your selected songs are sent to the game server.</p>
    </section>
    <section><h2>How we use information</h2>
      <p>We use information to sign you in, remember your games, save votes, show challenges, pair TV displays, move guest participation to a signed-in account, handle feedback and protect or troubleshoot the service.</p>
      <p>Google sign-in is used for basic identity. The game does not request access to your Gmail messages, contacts or Google Drive files. We do not sell personal information or use Google account data for advertising.</p>
    </section>
    <section><h2>Who can see it</h2>
      <p>Your display name and saved songs are visible to other players in the same game and on connected game displays. The host can edit players' votes. Treat invite links and game codes as information you share with people you want in the game.</p>
      <p>Account email addresses are not included in the game's player list. The site operator can access stored account/game information and feedback for administration and support.</p>
      <p>AWS hosts the website and backend; the backend is configured in Sydney, Australia. Hosting delivery, sign-in providers and other external services may process technical information outside Australia under their own policies. Google handles its own sign-in process. The site loads fonts from Google Fonts, and radio playback connects to the external triple j stream and its delivery provider. These services can receive your IP address and request information when your browser connects to them.</p>
      <p>Brevo delivers sign-in code emails. It receives the recipient email address, email content and delivery information to provide that service, and may process this information outside Australia. Codes are for signing in, not marketing subscriptions.</p>
    </section>
    <section><h2>Browser storage</h2>
      <p>The game uses browser storage for your sign-in token, account details, unsaved vote drafts and temporary guest-account recovery information. Clearing site data or using a different browser can remove local drafts and access to an unlinked guest account. Signing out does not itself delete your server account or saved votes.</p>
    </section>
    <section><h2>Retention and security</h2>
      <p>Account and game records are kept for operating the annual game and may be removed when the server is reset or retired. There is no automatic per-account deletion schedule, and long-term storage or recovery is not guaranteed. Feedback or support correspondence may be kept separately where needed to resolve issues.</p>
      <p>Sign-in codes expire after 10 minutes and are single-use. We keep a hash of the email address and a recent request timestamp to limit repeated code requests; stale request-limit records are periodically removed.</p>
      <p>We use measures such as HTTPS, restricted administrative access and encrypted server storage. These reduce risk but cannot guarantee that information will never be lost or accessed without permission.</p>
    </section>
    <section><h2>Access, correction, deletion and complaints</h2>
      <p>You can change your display name and edit your own votes in the game. To request access to, correction of or deletion of your account and related information, or to make a privacy complaint, email <Contact />. We may ask for enough information to verify your account before acting. Do not send passwords or sign-in tokens.</p>
      <p>You can also revoke the game's access through your Google account settings. Revoking provider access does not automatically delete records already stored by the game; contact us for deletion.</p>
    </section>
    <section><h2>Updates</h2><p>We will update this page when our information practices change and revise the date above. Contact <Contact /> if you have questions about a change.</p></section>
  </>;
}

function TermsOfService() {
  return <>
    <p>These terms apply to Hottest 100 The Game at hottest100game.com, an independent fan project operated by Hugh in Australia. By using the game, you agree to these terms. Questions can be sent to <Contact />.</p>
    <section><h2>The game</h2><p>The site lets friends create and join games, add song selections and follow optional challenges during triple j's Hottest 100. It is not an official voting service, and adding songs here does not submit a vote to triple j.</p><p>The project is not affiliated with, endorsed by or sponsored by triple j or the Australian Broadcasting Corporation. Third-party names, music and branding belong to their respective owners.</p></section>
    <section><h2>Adults and optional participation</h2><p>This drinking-game service is intended for adults aged 18 and over. Every challenge is optional. You can skip any rule or use a non-alcoholic drink. Do not pressure anyone to drink, undertake an unsafe challenge, drink and drive, or break the law. You are responsible for deciding whether a challenge is appropriate for you.</p></section>
    <section><h2>Accounts and game access</h2><p>Use only accounts you are authorised to access, keep your credentials private and do not impersonate other people. Guests can play without linking a social account, but guest access may be lost if browser storage is cleared or the browser changes.</p><p>Game codes and invitations let other people join. Only share them with people you want in your game. Players can see each other's display names and song selections, and hosts can edit votes in their game. A host may close a game.</p></section>
    <section><h2>Acceptable use</h2><p>Do not use the service to harass others, share unlawful content or personal information without permission, send spam, bypass access restrictions or interfere with the service. We may restrict access or remove content/accounts to address abuse, security concerns or operational problems.</p><p>Only submit names, votes and feedback you have the right to provide. You allow us to store and display those submissions as needed to operate the game and handle your feedback.</p></section>
    <section><h2>Availability and accuracy</h2><p>The game is a free seasonal hobby project. Live metadata, song matching, screenshot recognition, radio timing and challenges may be inaccurate, delayed or unavailable. Check recognised votes before saving them.</p><p>We may update, suspend or retire the service. Accounts and game data may be removed between seasons, and we do not promise permanent storage or recovery. Do not rely on the game as your only record of information you need to keep.</p></section>
    <section><h2>External services and privacy</h2><p>Social sign-in, hosting, fonts and radio streaming involve external services with their own terms and policies. Our <a href="/privacy-policy">privacy policy</a> explains how this project handles information.</p></section>
    <section><h2>Your rights</h2><p>Nothing in these terms excludes or limits rights or remedies that cannot lawfully be excluded or limited, including any applicable rights under Australian Consumer Law.</p></section>
    <section><h2>Changes and contact</h2><p>We may revise these terms as the service changes. The current version and update date will be published here. If you do not agree with the terms, stop using the service. For support or questions, email <Contact />.</p></section>
  </>;
}
