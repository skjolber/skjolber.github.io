/*
 * Seasonal hats for the About photo.
 *
 * The hat is picked from today's date: tournaments and Games first, then the
 * yearly seasons. Preview any hat with ?hat=<id>, or hide it with ?hat=none.
 * Hovering (or tapping) the hat shows a label for the occasion.
 *
 * Hats are drawn in the photo's own pixel space (img/guy.jpg is 1024 x 1024).
 * Most use local coordinates where (0, 0) is the middle of the hat band, just
 * above the hairline, and negative y is up.
 */

/** Tournaments and Games, inclusive local dates. These win over the yearly seasons. */
export const EVENTS = [
  ['winter-olympics', '2026-02-06', '2026-02-22', 'Milano Cortina 2026'],
  ['football', '2026-06-11', '2026-07-19', 'FIFA World Cup 2026'],
  ['football', '2027-06-24', '2027-07-25', "FIFA Women's World Cup 2027"],
  ['football', '2028-06-09', '2028-07-09', 'UEFA Euro 2028'],
  ['summer-olympics', '2028-07-14', '2028-07-30', 'Los Angeles 2028'],
  ['winter-olympics', '2030-02-01', '2030-02-17', 'French Alps 2030'],
  ['football', '2030-06-08', '2030-07-21', 'FIFA World Cup 2030'], // provisional dates
];

/** Every year, [month, day] inclusive; a range may wrap over new year. */
export const SEASONS = [
  ['xmas', [12, 1], [12, 27], 'Christmas'],
  ['newyear', [12, 28], [1, 3], 'New Year'],
  ['summer', [6, 21], [8, 15], 'Summer holiday'],
];

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const comingYear = (date) => (date.getMonth() === 11 ? date.getFullYear() + 1 : date.getFullYear());

/** The hat for a date, as { id, name }, or null when there is none. */
export function hatFor(date = new Date()) {
  const day = isoDate(date);
  const event = EVENTS.find(([, from, to]) => from <= day && day <= to);
  if (event) return { id: event[0], name: event[3] };

  const md = (date.getMonth() + 1) * 100 + date.getDate();
  const season = SEASONS.find(([, [fm, fd], [tm, td]]) => {
    const from = fm * 100 + fd;
    const to = tm * 100 + td;
    return from <= to ? from <= md && md <= to : md >= from || md <= to;
  });
  return season ? { id: season[0], name: season[3] } : null;
}

/** A hat by id for previews: the next event of that kind (or the latest one), or the season. */
export function hatById(id, date = new Date()) {
  const day = isoDate(date);
  const events = EVENTS.filter((e) => e[0] === id);
  if (events.length) {
    const event = events.find(([, , to]) => to >= day) ?? events[events.length - 1];
    return { id, name: event[3] };
  }
  const season = SEASONS.find((s) => s[0] === id);
  return season ? { id, name: season[3] } : null;
}

/** The hover label: a short heading and a greeting. */
export function labelFor({ id, name }, date = new Date()) {
  switch (id) {
    case 'xmas': return { title: 'Christmas', text: 'God jul! Merry Christmas.' };
    case 'newyear': return { title: 'New Year', text: `Godt nytt år! Happy ${comingYear(date)}.` };
    case 'summer': return { title: 'Summer holiday', text: 'God sommer! Happy holidays.' };
    case 'football': return { title: 'Football', text: `${name}. Heia Norge!` };
    case 'summer-olympics': return { title: 'Summer Olympics', text: `${name}. Heia Norge!` };
    case 'winter-olympics': return { title: 'Winter Olympics', text: `${name}. Heia Norge!` };
    default: return { title: name, text: '' };
  }
}

// ---------------------------------------------------------------- drawing

const HEAD = 'translate(452 228) rotate(-3) scale(1.06)';
const EYES = 'translate(458 332) rotate(-3)';

const round = (n) => Math.round(n * 10) / 10;
const points = (list) => list.map(([x, y]) => `${round(x)},${round(y)}`).join(' ');
const line = ([x1, y1], [x2, y2]) => `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}"/>`;

/** Regular polygon; rotation in degrees with 0 pointing up; squash flattens it vertically. */
function polygon(cx, cy, radius, rotation, sides = 5, squash = 1) {
  return Array.from({ length: sides }, (_, i) => {
    const a = ((rotation + (360 / sides) * i) * Math.PI) / 180;
    return [cx + radius * Math.sin(a), cy - radius * Math.cos(a) * squash];
  });
}

const SHARED_DEFS = `
  <filter id="hat-shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="10" stdDeviation="9" flood-color="#000" flood-opacity=".32"/></filter>
  <filter id="hat-shadow-sm" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#000" flood-opacity=".3"/></filter>
  <filter id="hat-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter>
  <linearGradient id="hat-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe7a3"/><stop offset=".5" stop-color="#e8b04a"/><stop offset="1" stop-color="#b5771c"/></linearGradient>
  <linearGradient id="hat-gold-deep" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2c96a"/><stop offset="1" stop-color="#a86a14"/></linearGradient>`;

const contactShadow = (cy, rx, ry, opacity = 0.35) =>
  `<ellipse cx="0" cy="${cy}" rx="${rx}" ry="${ry}" fill="#000" opacity="${opacity}" filter="url(#hat-blur)"/>`;

/** Black and white football panels around a centre point, clipped by the caller. */
function footballPanels(cx, cy, size, squash = 0.88) {
  const centre = polygon(cx, cy, size, 0, 5, squash);
  let panels = `<polygon points="${points(centre)}"/>`;
  let seams = '';
  const outer = [];
  for (let i = 0; i < 5; i++) {
    const rad = (72 * i * Math.PI) / 180;
    const p = polygon(cx + 2.6 * size * Math.sin(rad), cy - 2.6 * size * Math.cos(rad) * squash, size * 0.92, 72 * i + 180, 5, squash);
    outer.push(p);
    panels += `<polygon points="${points(p)}"/>`;
    seams += line(centre[i], p[0]);
  }
  for (let i = 0; i < 5; i++) {
    const p = outer[i];
    seams += line(p[4], outer[(i + 1) % 5][1]);
    for (const k of [2, 3]) {
      const [x, y] = p[k];
      const len = Math.hypot(x - cx, y - cy);
      seams += line(p[k], [x + ((x - cx) / len) * size * 1.4, y + ((y - cy) / len) * size * 1.4]);
    }
  }
  return { panels, seams };
}

/** A gold medal on a ribbon in Norwegian colours, hanging from the neck (photo coordinates). */
function medal() {
  const strap = (d) => `<path d="${d}" fill="#c8102e"/>`;
  const stripe = (a, b) => `<path d="M ${a} L ${b}" stroke="#fbf9f5" stroke-width="13"/><path d="M ${a} L ${b}" stroke="#00205b" stroke-width="5"/>`;
  const star = points(Array.from({ length: 10 }, (_, i) => {
    const a = (i * 36 * Math.PI) / 180;
    const r = i % 2 ? 11 : 26;
    return [462 + r * Math.sin(a), 702 - r * Math.cos(a)];
  }));
  return `<g filter="url(#hat-shadow-sm)">
      ${strap('M 372 566 L 406 560 L 474 660 L 444 668 Z')}${stripe('389 563', '459 664')}
      ${strap('M 556 560 L 590 566 L 482 668 L 452 660 Z')}${stripe('573 563', '467 664')}
      <rect x="446" y="650" width="32" height="20" rx="5" fill="url(#hat-gold-deep)" stroke="#8c5c12" stroke-width="2"/>
      <circle cx="462" cy="702" r="44" fill="url(#hat-gold)" stroke="#8c5c12" stroke-width="4"/>
      <circle cx="462" cy="702" r="33" fill="none" stroke="#8c5c12" stroke-opacity=".55" stroke-width="3"/>
      <polygon points="${star}" fill="url(#hat-gold-deep)" stroke="#8c5c12" stroke-width="2" stroke-linejoin="round"/>
      <path d="M 430 684 A 36 36 0 0 1 460 664" stroke="#fff" stroke-opacity=".7" stroke-width="5" stroke-linecap="round" fill="none"/>
    </g>`;
}

function santa() {
  const fluff = [];
  for (let i = 0, x = -204; x <= 204; i++, x += 24) {
    fluff.push(`<circle cx="${x}" cy="${i % 2 ? -52 : -56}" r="${i % 3 ? 20 : 24}"/>`);
    fluff.push(`<circle cx="${x + 12}" cy="${i % 2 ? 4 : 8}" r="${i % 3 ? 18 : 21}"/>`);
  }
  return {
    defs: `<linearGradient id="hat-red" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ef3b3f"/><stop offset="1" stop-color="#a3161d"/></linearGradient>
      <linearGradient id="hat-fur" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#fbf9f5"/><stop offset="1" stop-color="#dcd5ca"/></linearGradient>`,
    body: `${contactShadow(14, 200, 24)}
      <path d="M -192 -28 C -182 -175 -70 -285 70 -298 C 190 -308 272 -232 312 -108 C 286 -150 246 -186 214 -166 C 204 -112 200 -64 196 -28 Z" fill="url(#hat-red)"/>
      <path d="M 214 -166 C 246 -186 286 -150 312 -108 C 272 -176 232 -206 184 -210 C 200 -196 210 -184 214 -166 Z" fill="#7d0f16" opacity=".55"/>
      <path d="M -150 -70 C -128 -176 -50 -252 48 -268" stroke="#ff8a7e" stroke-width="16" stroke-linecap="round" fill="none" opacity=".3"/>
      <g fill="url(#hat-fur)"><rect x="-216" y="-64" width="432" height="76" rx="36"/>${fluff.join('')}</g>
      <g fill="#fbf9f5"><circle cx="318" cy="-94" r="44"/><circle cx="292" cy="-74" r="22"/><circle cx="342" cy="-120" r="20"/><circle cx="346" cy="-80" r="22"/></g>
      <circle cx="326" cy="-82" r="30" fill="#dcd5ca" opacity=".55"/>`,
  };
}

function partyHat(date) {
  const stripes = [];
  for (let i = -6; i <= 6; i++) {
    const x = i * 62;
    stripes.push(`<path d="M ${x - 150} 40 L ${x + 10} -360 L ${x + 40} -360 L ${x - 120} 40 Z" fill="${i % 2 ? '#ffb547' : '#ff4a3d'}"/>`);
  }
  const zigzag = [];
  for (let x = -128; x <= 128; x += 16) zigzag.push([x, (x / 16) % 2 ? -12 : 6]);
  const fringe = [];
  for (let i = 0; i < 14; i++) {
    const a = ((i * 360) / 14) * (Math.PI / 180);
    const len = i % 2 ? 46 : 62;
    fringe.push(`<line x1="0" y1="-332" x2="${round(Math.sin(a) * len)}" y2="${round(-332 - Math.cos(a) * len)}" stroke="${i % 3 ? '#ffb547' : '#ff4a3d'}"/>`);
  }
  const confetti = [
    [-330, -180, '#ffb547', 30], [-270, -300, '#ff4a3d', -20], [-385, -40, '#9aa4b5', 60], [290, -300, '#ffb547', 15],
    [360, -160, '#ff4a3d', -40], [335, -20, '#fbf9f5', 25], [-255, 70, '#fbf9f5', -50], [265, 95, '#ffb547', 70],
    [-150, -360, '#9aa4b5', 10], [180, -385, '#fbf9f5', -30], [-400, 150, '#ff4a3d', 20], [400, 60, '#9aa4b5', -15],
  ].map(([x, y, fill, rot], i) => (i % 3 === 2
    ? `<circle cx="${x}" cy="${y}" r="9" fill="${fill}"/>`
    : `<rect x="-7" y="-14" width="14" height="28" rx="3" fill="${fill}" transform="translate(${x} ${y}) rotate(${rot})"/>`));
  return {
    defs: `<clipPath id="hat-cone"><path d="M -125 0 L 0 -330 L 125 0 Q 0 26 -125 0 Z"/></clipPath>
      <linearGradient id="hat-cone-shade" x1="0" y1="0" x2="1" y2="0"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>`,
    body: `<g>${confetti.join('')}</g>
      <g transform="translate(-30 0) rotate(-12)">
        ${contactShadow(10, 130, 20)}
        <g clip-path="url(#hat-cone)"><rect x="-140" y="-340" width="280" height="380" fill="#12141a"/>${stripes.join('')}
          <rect x="-140" y="-340" width="280" height="380" fill="url(#hat-cone-shade)"/></g>
        <polyline points="${points(zigzag)}" stroke="#fbf9f5" stroke-width="10" stroke-linejoin="round" fill="none"/>
        <g stroke-width="8" stroke-linecap="round">${fringe.join('')}</g>
        <circle cx="0" cy="-332" r="16" fill="#ffb547"/>
        <g transform="translate(-4 -132) rotate(4)"><rect x="-62" y="-30" width="124" height="56" rx="14" fill="#fbf9f5"/>
          <text x="0" y="10" text-anchor="middle" font-family="Space Grotesk, Inter, sans-serif" font-weight="700" font-size="36" fill="#12141a">${comingYear(date)}</text></g>
      </g>`,
  };
}

function sunglasses() {
  const lens = 'M -128 -32 C -128 -43 -121 -48 -110 -48 L -22 -48 C -12 -48 -7 -42 -8 -32 L -13 12 C -16 35 -32 48 -55 48 L -88 48 C -112 48 -126 34 -128 12 Z';
  const shine = '<path d="M -112 -40 L -84 -40 L -122 20 L -126 -6 Z M -70 -40 L -58 -40 L -104 40 L -114 34 Z" fill="#fff" opacity=".28"/>';
  const side = (flip) => `<g ${flip ? 'transform="scale(-1 1)"' : ''}>
      <path d="${lens}" fill="url(#hat-shade-lens)"/>
      <g clip-path="url(#hat-lens-clip)">${shine}<rect x="-130" y="16" width="124" height="40" fill="url(#hat-sunset)" opacity=".35"/></g>
      <path d="${lens}" fill="none" stroke="#ff4a3d" stroke-width="12" stroke-linejoin="round"/>
      <path d="M -127 -30 L -172 -24" stroke="#ff4a3d" stroke-width="11" stroke-linecap="round"/>
      <circle cx="-116" cy="-36" r="4" fill="#fbf9f5"/>
    </g>`;
  return {
    anchor: EYES,
    defs: `<clipPath id="hat-lens-clip"><path d="${lens}"/></clipPath>
      <linearGradient id="hat-shade-lens" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1f2e"/><stop offset=".6" stop-color="#2c3a5c"/><stop offset="1" stop-color="#121625"/></linearGradient>
      <linearGradient id="hat-sunset" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffb547"/><stop offset="1" stop-color="#ff4a3d"/></linearGradient>`,
    body: `${contactShadow(46, 150, 26, 0.22)}${side(false)}${side(true)}
      <path d="M -12 -36 Q 0 -50 12 -36" stroke="#ff4a3d" stroke-width="11" fill="none" stroke-linecap="round"/>`,
  };
}

function vikingHelmet() {
  const dome = 'M -198 -16 C -198 -172 -110 -262 0 -262 C 110 -262 198 -172 198 -16 Z';
  const horn = 'M -170 -118 C -252 -122 -314 -184 -322 -306 Q -320 -322 -306 -314 C -288 -236 -238 -200 -158 -182 Z';
  const ridges = [0.25, 0.42, 0.58].map((t) => {
    const x = -170 - 130 * t;
    const y = -150 - 110 * t * t;
    return `<path d="M ${round(x - 20 + 10 * t)} ${round(y + 26 - 6 * t)} Q ${round(x - 6)} ${round(y + 4)} ${round(x + 14 - 14 * t)} ${round(y - 22 + 10 * t)}" />`;
  }).join('');
  const rivets = [];
  for (let y = -40; y >= -240; y -= 34) rivets.push(`<circle cx="0" cy="${y}" r="5.5"/>`);
  for (let x = -180; x <= 180; x += 40) rivets.push(`<circle cx="${x}" cy="-30" r="5"/>`);
  const ball = footballPanels(0, -138, 22, 0.94);
  const hornPair = (flip) => `<g ${flip ? 'transform="scale(-1 1)"' : ''}>
      <path d="${horn}" fill="url(#hat-horn)" stroke="#a88c58" stroke-width="3"/>
      <g fill="none" stroke="#a88c58" stroke-width="5" stroke-linecap="round" opacity=".75">${ridges}</g>
      <ellipse cx="-172" cy="-150" rx="18" ry="38" fill="url(#hat-steel)" stroke="#4b5363" stroke-width="3"/>
    </g>`;
  return {
    defs: `<clipPath id="hat-dome"><path d="${dome}"/></clipPath>
      <clipPath id="hat-ball"><circle cx="0" cy="-138" r="62"/></clipPath>
      <radialGradient id="hat-steel" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="#f4f6f9"/><stop offset=".45" stop-color="#b4bcc8"/><stop offset="1" stop-color="#525a6a"/></radialGradient>
      <linearGradient id="hat-horn" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#e9dcb8"/><stop offset=".5" stop-color="#fff9ec"/><stop offset="1" stop-color="#d4bb85"/></linearGradient>
      <radialGradient id="hat-ball-shade" cx=".38" cy=".3" r=".8"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>`,
    body: `${contactShadow(12, 200, 22)}
      ${hornPair(false)}${hornPair(true)}
      <path d="${dome}" fill="url(#hat-steel)" stroke="#4b5363" stroke-width="3"/>
      <g clip-path="url(#hat-dome)"><rect x="-22" y="-270" width="44" height="260" fill="#7a8394"/><rect x="-22" y="-270" width="6" height="260" fill="#fff" opacity=".25"/></g>
      <g fill="#e6eaf0" stroke="#4b5363" stroke-width="1.5">${rivets.join('')}</g>
      <circle cx="0" cy="-138" r="64" fill="#fbf9f5" stroke="#12141a" stroke-width="6"/>
      <g clip-path="url(#hat-ball)"><g fill="#12141a">${ball.panels}</g><g stroke="#12141a" stroke-width="3.5" stroke-linecap="round">${ball.seams}</g>
        <circle cx="0" cy="-138" r="64" fill="url(#hat-ball-shade)"/></g>
      <rect x="-208" y="-48" width="416" height="56" rx="18" fill="#ba0c2f" stroke="#7d0a20" stroke-width="3"/>
      <rect x="-208" y="-31" width="416" height="21" fill="#fbf9f5"/>
      <rect x="-208" y="-25" width="416" height="9" fill="#00205b"/>`,
  };
}

function laurel() {
  const P0 = [-214, -30];
  const P1 = [-122, 30];
  const P2 = [-6, 22];
  const at = (t, k) => (1 - t) * (1 - t) * P0[k] + 2 * (1 - t) * t * P1[k] + t * t * P2[k];
  const leaf = (len, w) => `M 0 0 C ${round(len * 0.25)} ${round(-w)} ${round(len * 0.72)} ${round(-w)} ${round(len)} 0 C ${round(len * 0.72)} ${round(w * 0.8)} ${round(len * 0.25)} ${round(w * 0.8)} 0 0 Z`;
  const back = [];
  const front = [];
  for (let i = 0; i < 18; i++) {
    const t = 0.02 + i * 0.056;
    const x = at(t, 0);
    const y = at(t, 1);
    const tx = 2 * (1 - t) * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0]);
    const ty = 2 * (1 - t) * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1]);
    const dir = (Math.atan2(-ty, -tx) * 180) / Math.PI; // leaves point towards the back of the head
    for (const [side, spread, size, layer] of [[-1, 40, 1.15, front], [1, 26, 0.85, front], [-1, 16, 0.9, back]]) {
      const len = (30 + 30 * t) * size;
      const w = len * 0.34;
      const g = `<g transform="translate(${round(x)} ${round(y)}) rotate(${round(dir + side * spread)})"><path d="${leaf(len, w)}"/><path d="M 4 0 Q ${round(len * 0.5)} ${round(-w * 0.12)} ${round(len - 5)} 0" class="vein"/></g>`;
      layer.push(g, `<g transform="scale(-1 1)">${g}</g>`);
    }
  }
  const stem = `M ${P0[0]} ${P0[1]} Q ${P1[0]} ${P1[1]} ${P2[0]} ${P2[1]}`;
  return {
    defs: `<linearGradient id="hat-olive" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9c25a"/><stop offset=".55" stop-color="#6f8f2e"/><stop offset="1" stop-color="#3f5a1a"/></linearGradient>
      <linearGradient id="hat-olive-deep" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d8a2c"/><stop offset="1" stop-color="#2f4512"/></linearGradient>`,
    body: `${contactShadow(20, 210, 24, 0.3)}
      <g fill="none" stroke="#5a4a1c" stroke-width="8" stroke-linecap="round"><path d="${stem}"/><path d="${stem}" transform="scale(-1 1)"/></g>
      <g fill="url(#hat-olive-deep)" stroke="#26380e" stroke-width="1.5">${back.join('')}</g>
      <g fill="url(#hat-olive)" stroke="#2f4512" stroke-width="1.5">${front.join('')}</g>
      <g fill="#4a3a6b" stroke="#2a2040" stroke-width="2"><circle cx="-11" cy="24" r="10"/><circle cx="11" cy="26" r="10"/><circle cx="0" cy="8" r="9"/></g>`,
    extra: medal(),
  };
}

function skiHat() {
  const beanie = 'M -204 -22 C -210 -200 -112 -294 0 -294 C 112 -294 210 -200 204 -22 Z';
  const petal = 'M 0 0 L 6 -8 L 0 -21 L -6 -8 Z';
  const rose = Array.from({ length: 8 }, (_, i) => `<path d="${petal}" transform="rotate(${i * 45})"/>`).join('');
  const roses = [-176, -110, -44, 22, 88, 154].map((x) => `<use href="#hat-selbu" x="${x + 11}" y="-128"/>`).join('');
  const ribs = [];
  for (let x = -204; x <= 204; x += 12) ribs.push(`<path d="M ${x} -66 V 10"/>`);
  const fluff = [];
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 11 : 18;
    for (let i = 0; i < n; i++) {
      const a = ((i + ring * 0.5) * (360 / n) * Math.PI) / 180;
      const r = ring ? 26 : 46;
      fluff.push(`<circle cx="${round(Math.sin(a) * r)}" cy="${round(-312 - Math.cos(a) * r * 0.92)}" r="${ring ? 17 : 15}" fill="${(i + ring) % 5 === 0 ? '#1d2a52' : '#fbf9f5'}"/>`);
    }
  }
  const lens = 'M -128 -234 C -60 -250 60 -250 128 -234 L 124 -176 C 60 -162 -60 -162 -124 -176 Z';
  return {
    defs: `<clipPath id="hat-beanie"><path d="${beanie}"/></clipPath>
      <clipPath id="hat-goggle"><path d="${lens}"/></clipPath>
      <g id="hat-selbu">${rose}</g>
      <pattern id="hat-lus" width="30" height="26" patternUnits="userSpaceOnUse">
        <path d="M 7 6 h5 M 9.5 3.5 v5 M 22 19 h5 M 24.5 16.5 v5" stroke="#fbf9f5" stroke-width="3" stroke-linecap="round"/></pattern>
      <pattern id="hat-knit" width="14" height="12" patternUnits="userSpaceOnUse"><path d="M 0 0 L 7 9 L 14 0" stroke="#000" stroke-opacity=".2" stroke-width="2" fill="none"/></pattern>
      <radialGradient id="hat-beanie-shade" cx=".4" cy=".3" r=".85"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></radialGradient>
      <radialGradient id="hat-pompom" cx=".38" cy=".32" r=".7"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d8d1c6"/></radialGradient>
      <linearGradient id="hat-mirror" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset=".35" stop-color="#ff8a3d"/><stop offset=".7" stop-color="#c2185b"/><stop offset="1" stop-color="#2c3a5c"/></linearGradient>`,
    body: `${contactShadow(14, 200, 22)}
      <path d="${beanie}" fill="#c8102e"/>
      <g clip-path="url(#hat-beanie)">
        <rect x="-220" y="-300" width="440" height="130" fill="url(#hat-lus)"/>
        <rect x="-220" y="-170" width="440" height="6" fill="#1d2a52"/>
        <rect x="-220" y="-162" width="440" height="68" fill="#fbf9f5"/>
        <g fill="#1d2a52">${roses}</g>
        <rect x="-220" y="-94" width="440" height="6" fill="#1d2a52"/>
        <rect x="-220" y="-300" width="440" height="300" fill="url(#hat-knit)"/>
        <rect x="-220" y="-300" width="440" height="300" fill="url(#hat-beanie-shade)"/>
        <path d="M -220 -218 C -120 -232 120 -232 220 -218 L 220 -192 C 120 -206 -120 -206 -220 -192 Z" fill="#12141a"/>
      </g>
      <path d="${lens}" fill="url(#hat-mirror)" stroke="#12141a" stroke-width="12" stroke-linejoin="round"/>
      <g clip-path="url(#hat-goggle)"><path d="M -90 -254 L -50 -254 L -110 -156 L -150 -156 Z M -30 -254 L -12 -254 L -72 -156 L -90 -156 Z" fill="#fff" opacity=".35"/></g>
      <path d="M -24 -166 Q 0 -184 24 -166" fill="#12141a"/>
      <rect x="-214" y="-66" width="428" height="78" rx="26" fill="#1d2a52"/>
      <rect x="-214" y="-66" width="428" height="78" rx="26" fill="url(#hat-lus)" opacity=".8"/>
      <g stroke="#000" stroke-opacity=".2" stroke-width="4">${ribs.join('')}</g>
      <circle cx="0" cy="-312" r="54" fill="url(#hat-pompom)"/>${fluff.join('')}
      <circle cx="0" cy="-312" r="30" fill="url(#hat-pompom)"/>`,
    extra: medal(),
  };
}

const DRAW = {
  xmas: santa,
  newyear: partyHat,
  summer: sunglasses,
  football: vikingHelmet,
  'summer-olympics': laurel,
  'winter-olympics': skiHat,
};

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** SVG markup for a hat, sized to overlay the 1024 x 1024 portrait, plus its label. */
export function hatMarkup(hat, date = new Date()) {
  const art = DRAW[hat.id](date);
  const { title, text } = labelFor(hat, date);
  return `<svg class="hat-layer" viewBox="0 0 1024 1024" aria-hidden="true">
      <defs>${SHARED_DEFS}${art.defs}</defs>
      ${art.extra ? `<g class="hat-part hat-extra">${art.extra}</g>` : ''}
      <g class="hat-part hat" data-hat="${hat.id}" transform="${art.anchor ?? HEAD}">
        <g class="hat__inner" filter="url(#hat-shadow)">${art.body}</g>
      </g>
    </svg>
    <p class="hat-label"><b>${escape(title)}</b> ${escape(text)}</p>`;
}

/** Put today's hat (or the one asked for with ?hat=) on the photo. */
export function wearHat(figure, { date = new Date(), search = window.location.search } = {}) {
  if (!figure) return null;
  const asked = new URLSearchParams(search).get('hat');
  if (asked === 'none') return null;
  const hat = asked in DRAW ? hatById(asked, date) : hatFor(date);
  if (!hat) return null;

  figure.insertAdjacentHTML('beforeend', hatMarkup(hat, date));
  const layer = figure.querySelector('.hat-layer');
  // A stylesheet from before the hats (say, a copy cached across a deploy) would lay
  // the SVG out as a second full-size image under the photo. Go without a hat then.
  if (getComputedStyle(layer).position !== 'absolute') {
    layer.remove();
    figure.querySelector('.hat-label').remove();
    return null;
  }
  figure.classList.add('has-hat');

  // label on hover; tap toggles it on touch screens
  const setHover = (on) => figure.classList.toggle('hat-hover', on);
  figure.querySelectorAll('.hat-part').forEach((part) => {
    part.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setHover(true); });
    part.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') setHover(false); });
    part.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.stopPropagation();
      setHover(!figure.classList.contains('hat-hover'));
    });
  });
  document.addEventListener('pointerdown', () => setHover(false));

  // entrance once the photo is well in view
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    figure.classList.add('hat-in');
  } else {
    new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting) return;
      figure.classList.add('hat-in');
      observer.disconnect();
    }, { threshold: 0.6 }).observe(figure);
  }
  return hat;
}

if (typeof document !== 'undefined') wearHat(document.querySelector('.about__photo'));
