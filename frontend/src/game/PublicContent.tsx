import { LegalLinks } from './LegalPages';
import { formatEventStart } from './event-time';

export function EventStartTime({ startsAt = __BUNDLED_EVENT_CONFIG__.starts_at }: { startsAt?: string }) {
  return <time dateTime={startsAt}>{formatEventStart(startsAt)}</time>;
}

export function GameIntroduction() {
  return <p className="game-introduction">A Hottest 100 drinking game for triple j's countdown. Host a party, add your votes and follow live song rules and personal challenges with your mates on a phone or TV.</p>;
}

export function GameGuide() {
  return <div className="game-guide">
    <section aria-labelledby="party-setup"><h2 id="party-setup">Set up your Hottest 100 drinking game</h2>
      <p>Hottest 100 The Game is an unofficial triple j drinking game that runs in your browser during the Hottest 100. It tracks song rules, personal vote challenges and countdown challenges as songs play, so your group can follow along together.</p>
      <ol>
        <li><strong>Host a party.</strong> Open the homepage, choose Host a game and sign in with Google or an email code.</li>
        <li><strong>Invite your mates.</strong> Share the party link or game code, or let players scan the game's QR code. Guests can join with a display name.</li>
        <li><strong>Add your Top 10.</strong> Choose up to ten songs you voted for. You can search for songs or import a vote screenshot, review the matches and save your selections.</li>
        <li><strong>Listen and play.</strong> Put the game on a shared screen or pair a TV through TV mode. Listen to triple j together and adjust the rules delay to match your radio or stream.</li>
      </ol>
    </section>
    <section aria-labelledby="game-rules"><h2 id="game-rules">How the rules work</h2>
      <ul>
        <li><strong>Song rules:</strong> a rule or challenge for the group appears as each countdown song plays.</li>
        <li><strong>Your votes:</strong> players who selected that song get an extra personal or group challenge.</li>
        <li><strong>Countdown challenges:</strong> selected countdown positions bring extra challenges alongside the song rules.</li>
      </ul>
      <p>The display rotates through the applicable rules. Players' selected songs are marked off as they play.</p>
    </section>
    <section aria-labelledby="game-questions"><h2 id="game-questions">Questions about playing</h2>
      <h3>When does the Hottest 100 of {__BUNDLED_EVENT_CONFIG__.year} start?</h3>
      <p><EventStartTime />. See <a href="https://www.abc.net.au/triplej/countdown/hottest100/keyinfo">triple j's official schedule</a> for broadcast information. The countdown year refers to the music being counted down; the broadcast takes place the following January.</p>
      <h3>Can I play without hosting a party?</h3>
      <p>Yes. Choose Just the drinking rules on the homepage for the standalone song rules and countdown challenges. Host a party if you want challenges linked to your friends' votes.</p>
      <h3>Do all players need an account or need to have voted?</h3>
      <p>The host signs in to create a party. Other players can join as guests with a display name. Votes are optional: you can still follow the group song rules without adding any songs.</p>
      <h3>Can we use a phone and a TV?</h3>
      <p>Yes. Players can join and add their songs on their phones while a shared TV shows the game. Use TV mode to pair a display, then approve it from the host's controls.</p>
      <h3>Is this an official triple j game?</h3>
      <p>No. Hottest 100 The Game is an independent fan project and is not affiliated with or endorsed by triple j or the ABC. Check triple j's official announcements for broadcast dates and times.</p>
    </section>
  </div>;
}

export function PublicHome({ preview }: { preview: boolean }) {
  return <div className="game-app"><main className="panel home">
    <h1>Hottest 100<br /><span>The Game</span></h1>
    <GameIntroduction />
    <p><EventStartTime /></p>
    {preview ? <p>Get ready to play along with the countdown. Read the guide to plan your party.</p> : <>
      <p>Join by game code, play just the drinking rules, or host a party with your friends' votes. JavaScript is required for the interactive game.</p>
      <noscript><p>Enable JavaScript to host or join a game. The how-to-play guide is available without it.</p></noscript>
    </>}
    <a className="subtle" href="/how-to-play">How to play</a>
    <LegalLinks />
  </main></div>;
}
