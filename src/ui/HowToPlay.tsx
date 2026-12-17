import { ENEMIES, ENEMY_ORDER, TOWERS, TOWER_ORDER } from '../game/config';
import { Icon } from './icons';

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Study the road',
    body: 'The rift opens at the portal and pours along the road to your Core. Arrow marks on the road point the way. Tap the Next day card at any time for full enemy intel: health, armour, speed and reward.',
  },
  {
    title: 'Build on stone pads',
    body: 'Pick a tower from the dock, then tap a stone pad. A ring shows its reach before you pay. Pads near bends and crossroads are worth the most.',
  },
  {
    title: 'Commit to a branch',
    body: 'Select a built tower to open its panel. Each tower offers two specialisations and three tiers. An upgrade is permanent for the run, so pick one branch and push it.',
  },
  {
    title: 'Make towers resonate',
    body: 'Ranger marks make every other tower hit harder; Frostwell chill makes Stormcoil chain farther and Bombard blast harder. Mix two kinds along one bend.',
  },
  {
    title: 'Follow the sun',
    body: 'Every day starts bright and ends under stars. Enemies move up to 22% faster at full night, so finish each day before the dark takes hold.',
  },
  {
    title: 'Take a Rift Boon',
    body: 'At the start of every day, choose one free blessing. Dawn waits while you decide, so take your time. Boons bend the whole run — more damage, richer kills, longer range, or a lantern that cancels the night rush.',
  },
  {
    title: 'Claim supply caches',
    body: 'Glowing crates drop beside the road during the day. Tap one before its ring runs out to gain credits, Core Pulse charge, or a core repair.',
  },
  {
    title: 'Bank the early start',
    body: 'Start a day before the dawn countdown ends and you keep the remaining seconds as credits. Clear a day and the core pays a bonus too.',
  },
  {
    title: 'Unleash the Core Pulse',
    body: 'Every kill charges the core. At full charge press Q, then tap the battlefield to open a slow field. Save it for the moment the road fills up.',
  },
  {
    title: 'Keep the Rift Fury',
    body: 'Defeat enemies in quick succession to build a Rift Fury streak. Every sixth kill in one streak pays bonus credits. Slow waves let the streak fade; a strong defence turns kills into a gold rush.',
  },
  {
    title: 'Spend Rift Shards',
    body: 'Each run pays Rift Shards. Spend them in Tower collection on permanent attunements: more starting credits, better salvage, even richer boons, and 3× speed.',
  },
  {
    title: 'Keep your progress',
    body: 'Battles save on this device as you play, so you can close the app and choose Resume battle later. To share progress between Chrome and a home-screen app, open Save & sync and link both with one Rift Key.',
  },
];

const TIPS: string[] = [
  'Upgrade one tower to tier 3 rather than three towers to tier 1 — the last tier is the biggest jump.',
  'Bombard shells break armour. Keep one near the Core for the Bulwarks and the Guardian.',
  'Frostwell alone kills slowly. Put a Ranger or Bombard next to it and let the chill double their work.',
  'A Shieldbearer softens hits for its neighbours. Kill it first, or pierce armour with Sharpshooter.',
  'Sell a tower at any time to get most of its cost back. Rebuilding is a valid strategy, not a mistake.',
  'Drag the battlefield to pan and tap the minimap to jump anywhere. The whole island is far larger than one screen.',
  'Empty stone pads show a soft gold ring. Select a tower, then tap a pad to build. Hold still over a pad with a mouse for a range preview.',
  'Rift Fury pays every six kills in one streak. Build a Frostwell or a Bombard in a tight bend to keep the streak alive.',
  'The Rift Guardian shields, summons adds and speeds up at two thirds and one third health. Keep the pulse for its final phase.',
  'Progress in Chrome and in the home-screen app is separate until you link them. Open Save & sync, create a Rift Key in the browser with your progress, then enter that key in the other app.',
  'Battles save automatically. If you close the app mid-fight, the main menu offers Resume battle. Winning or losing clears the saved battle.',
  'Check the Warden’s log in Tower collection. Each trophy pays Rift Shards once, so old saves collect any rewards they already earned.',
];

export function HowToPlayContent({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`howto${compact ? ' compact' : ''}`}>
      <section className="howto-intro">
        <p>
          The rifts are open. For twelve days and twelve nights, enemies pour from the portal toward your Core.
          Build, specialise, take your boons and hold the line — then break the Rift Guardian that comes with
          the last night.
        </p>
      </section>

      <section className="howto-section">
        <h3>
          <span className="howto-num">1</span> The loop
        </h3>
        <div className="howto-steps">
          {STEPS.map((step, index) => (
            <article className="howto-step" key={step.title}>
              <span className="howto-step-num">{String(index + 1).padStart(2, '0')}</span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.body}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="howto-section">
        <h3>
          <span className="howto-num">2</span> Controls
        </h3>
        <div className="howto-controls">
          <div className="howto-control-col">
            <span className="eyebrow">Keyboard</span>
            <dl>
              <div>
                <dt>1 – 4</dt>
                <dd>Pick a tower</dd>
              </div>
              <div>
                <dt>Click</dt>
                <dd>Build, select, confirm pulse</dd>
              </div>
              <div>
                <dt>Drag</dt>
                <dd>Pan the battlefield</dd>
              </div>
              <div>
                <dt>Wheel</dt>
                <dd>Zoom in and out</dd>
              </div>
              <div>
                <dt>Q</dt>
                <dd>Core Pulse</dd>
              </div>
              <div>
                <dt>Space</dt>
                <dd>Pause · the pause panel holds Help and Full screen</dd>
              </div>
              <div>
                <dt>U / S</dt>
                <dd>Upgrade / sell the open tower</dd>
              </div>
              <div>
                <dt>F / H</dt>
                <dd>Full screen / Help</dd>
              </div>
              <div>
                <dt>Esc</dt>
                <dd>Cancel the current action</dd>
              </div>
            </dl>
          </div>
          <div className="howto-control-col">
            <span className="eyebrow">Touch</span>
            <dl>
              <div>
                <dt>Tap</dt>
                <dd>Build, select, aim the pulse</dd>
              </div>
              <div>
                <dt>Drag</dt>
                <dd>Pan the battlefield</dd>
              </div>
              <div>
                <dt>Pinch</dt>
                <dd>Zoom the battlefield</dd>
              </div>
              <div>
                <dt>Hold</dt>
                <dd>Nothing to learn — every action is one tap</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="howto-section">
        <h3>
          <span className="howto-num">3</span> Your towers
        </h3>
        <div className="howto-roster">
          {TOWER_ORDER.map((id) => {
            const tower = TOWERS[id];
            return (
              <article className="howto-roster-row" key={id}>
                <span className="howto-roster-swatch" style={{ background: tower.color }} aria-hidden="true" />
                <div>
                  <strong>
                    {tower.name} <em>{tower.role}</em>
                    <span className="howto-cost">
                      <Icon name="coin" size={11} /> {tower.cost}
                    </span>
                  </strong>
                  <p>{tower.blurb}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="howto-section">
        <h3>
          <span className="howto-num">4</span> What comes through
        </h3>
        <div className="howto-roster">
          {ENEMY_ORDER.map((id) => {
            const enemy = ENEMIES[id];
            return (
              <article className={`howto-roster-row${id === 'boss' ? ' boss' : ''}`} key={id}>
                <span className="howto-roster-swatch" style={{ background: enemy.color }} aria-hidden="true" />
                <div>
                  <strong>
                    {enemy.name}
                    {id === 'boss' && <span className="howto-cost">Final day</span>}
                  </strong>
                  <p>{enemy.blurb}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="howto-section">
        <h3>
          <span className="howto-num">5</span> Field notes
        </h3>
        <ul className="howto-tips">
          {TIPS.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
