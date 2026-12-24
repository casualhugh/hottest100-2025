import { useEffect, useState } from 'react';
import { BookOpen, Headphones, Pause, Play as PlayIcon, Settings, Sparkles } from 'lucide-react';
import { GameGuide } from './PublicContent';

export default function HowToPlayCopy() {
  const [example, setExample] = useState(0);
  const [paused, setPaused] = useState(() => typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setExample(value => (value + 1) % 2), 7500);
    return () => window.clearInterval(timer);
  }, [paused]);
  const examples = [
    { label: 'Your votes', rule: 'Alex can only whisper until the next song.', extra: 'Forget? Take a sip.', explanation: 'Alex voted for this song, so Alex gets an extra challenge.' },
    { label: 'Song rule', rule: 'Drink if you own airpods', extra: '', explanation: 'This song rule applies to everyone, whether they voted for the song or not.' },
  ];
  const active = examples[example];
  return <>
    <p className="how-intro">A triple j drinking game for the Hottest 100.</p>
    <figure className="how-demo">
      <div className="how-demo-screen" role="img" aria-label={`Example game: party code winter. ${active.label}: ${active.rule} ${active.extra} Headphones On by Addison Rae is playing. Alex, Sam and Jess are in the party.`}>
        <div className="how-demo-header" aria-hidden="true"><div><span>Game code</span><strong>winter</strong></div><div className="how-demo-controls"><PlayIcon /><Settings /></div></div>
        <div className="how-demo-stage" aria-hidden="true"><div className="how-demo-rule" key={example}><span className="eyebrow">{active.label}</span><p>{active.rule}</p><span className="how-demo-extra">{active.extra || '\u00a0'}</span></div></div>
        <div className="how-demo-footer" aria-hidden="true"><strong>Headphones On</strong><span>Addison Rae</span><div>Alex <b>1/10</b><span>Sam <b>0/10</b></span>Jess <b>0/10</b></div></div>
      </div>
      <figcaption><p className="how-demo-caption">{active.explanation}</p><div className="how-demo-switcher" role="group" aria-label="Example rules">
        {examples.map((item, index) => <button key={item.label} className="secondary" aria-pressed={example === index} onClick={() => { setExample(index); setPaused(true); }}>{item.label}</button>)}
        <button className="secondary how-demo-pause" aria-label={paused ? 'Play example rotation' : 'Pause example rotation'} onClick={() => setPaused(value => !value)}>{paused ? <PlayIcon aria-hidden="true" /> : <Pause aria-hidden="true" />}</button>
      </div></figcaption>
    </figure>
    <ol className="how-steps">
      <li><span className="how-icon"><Headphones aria-hidden="true" /></span><div><h2>Listen together</h2><p>Get your mates together, put the game on the TV and get listening in.</p></div></li>
      <li><span className="how-icon"><BookOpen aria-hidden="true" /></span><div><h2>Follow the rules</h2><p>As each song plays, a rule or challenge appears for the group.</p></div></li>
      <li><span className="how-icon"><Sparkles aria-hidden="true" /></span><div><h2>Your pick, your challenge</h2><p>If you voted for the song, you get an extra challenge.</p></div></li>
    </ol>
    <GameGuide />
    <p className="how-footnote">Didn't vote? *cough* bitch I guess you can still play along.</p>
  </>;
}
