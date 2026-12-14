import { h, Fragment, createRoot, useState, useRef, useEffect, useLayoutEffect, useMemo,
  Button, Tooltip, Drawer, DrawerContent, DrawerTrigger, LinkButton, SegmentedControl, Select, Slider,
  ArrowUpRight, Music2, ListMusic, Play, Pause, SkipBack, SkipForward, Download,
} from '../../../../site/runtime/material-shell.js';

const data = await (await MotionKit.load.fetch('demo/data/motif.json')).json();
const VF = Vex.Flow;
const app = document.querySelector('#app');
const audio = document.querySelector('#audio');
const labels = data.intro.evidenceLabels;
const ink = 'var(--ink)';
const keyNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const scales = [
  ['C', 'D', 'E', 'F', 'G', 'A', 'B'], ['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C'],
  ['D', 'E', 'F#', 'G', 'A', 'B', 'C#'], ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D'],
  ['E', 'F#', 'G#', 'A', 'B', 'C#', 'D#'], ['F', 'G', 'A', 'Bb', 'C', 'D', 'E'],
  ['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#'], ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
  ['Ab', 'Bb', 'C', 'Db', 'Eb', 'F', 'G'], ['A', 'B', 'C#', 'D', 'E', 'F#', 'G#'],
  ['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A'], ['B', 'C#', 'D#', 'E', 'F#', 'G#', 'A#'],
];
const pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const fmt = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const keyLabel = key => (Array.isArray(key) ? key : [key]).map(k => k.replace(' major', ' 大调').replaceAll('Bb', 'B♭').replaceAll('Eb', 'E♭').replaceAll('Ab', 'A♭').replaceAll('Db', 'D♭').replaceAll('Gb', 'G♭').replaceAll('#', '♯')).join(' / ');
const validMode = value => (value === 'tracks' || value === 'rhythms' ? value : null);
const defaultTrackNo = data.tracks.find(t => t.scores.length).no;

const themeQuery = window.AtlasEmbedTheme.source === 'query' ? '&theme=' + window.AtlasEmbedTheme.theme : '';
let currentMode = validMode(new URLSearchParams(location.search).get('demo')) ?? 'tracks';
let lastTrackNo = defaultTrackNo;
let currentHash = location.hash || '';
let demoConn = null;

function buildHref(modeName = currentMode, hash = currentHash) {
  const cleanHash = hash ? (hash.startsWith('#') ? hash : `#${hash}`) : '';
  return `index.html?demo=${encodeURIComponent(modeName)}${themeQuery}${cleanHash}`;
}
function stateOf() {
  return {
    id: currentMode,
    href: buildHref(),
    title: currentMode === 'tracks' ? '曲目' : '节奏型',
  };
}
function reportState() {
  if (demoConn) demoConn.report(stateOf());
  else history.replaceState(history.state, '', buildHref());
}

function drawNotation(host, score, degrees) {
  host.replaceChildren();
  const mapped = [];
  score.notes.forEach((note, i) => {
    mapped.push({ ...note, index: i, degree: degrees[i] });
    for (const rest of score.rests || []) if (rest.afterNote === i) mapped.push({ rest: true, duration: rest.duration, index: null });
  });
  const bars = [];
  let bar = [];
  for (const note of mapped) {
    bar.push(note);
    if (score.barlines.some(b => b.afterNote === note.index)) { bars.push(bar); bar = []; }
  }
  if (bar.length) bars.push(bar);
  const minimum = Math.max(260, Math.max(...bars.map(b => b.length)) * 26 + 100);
  const available = host.clientWidth;
  const perRow = Math.max(1, Math.min(bars.length, Math.floor(available / Math.min(minimum, 330))));
  const width = Math.max(available, minimum * perRow);
  const barWidth = width / perRow;
  const height = Math.ceil(bars.length / perRow) * 188 + 4;
  const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
  renderer.resize(width, height);
  const ctx = renderer.getContext();
  ctx.setFillStyle(ink).setStrokeStyle(ink);
  const noteMap = new Map();
  const beams = [], tuplets = [], staves = [];
  const fifthKeys = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
  bars.forEach((notes, b) => {
    const row = Math.floor(b / perRow), column = b % perRow;
    const stave = new VF.Stave(column * barWidth + 5, row * 188 + 46, barWidth - 10);
    staves.push(stave);
    if (column === 0) {
      stave.addClef(score.clef || 'treble');
      if (score.keySignature) stave.addKeySignature(fifthKeys[score.keySignature.fifths + 7]);
      if (score.timeSignature) stave.addTimeSignature(score.timeSignature);
    }
    const startIndex = notes.find(n => n.index !== null)?.index;
    const lastIndex = notes.filter(n => n.index !== null).at(-1)?.index;
    const beginRepeat = score.repeatSigns.some(r => r.beforeNote === startIndex && r.type === 'start-repeat');
    const end = score.barlines.find(x => x.afterNote === lastIndex);
    stave.setBegBarType(beginRepeat ? VF.Barline.type.REPEAT_BEGIN : VF.Barline.type.NONE);
    stave.setEndBarType(end?.type === 'end-repeat' ? VF.Barline.type.REPEAT_END : end ? VF.Barline.type.SINGLE : VF.Barline.type.NONE);
    stave.setStyle({ fillStyle: ink, strokeStyle: ink });
    stave.getModifiers().forEach(modifier => modifier.setStyle({ fillStyle: ink, strokeStyle: ink }));
    stave.setContext(ctx).draw();
    const vexNotes = notes.map(note => {
      const duration = note.tuplet?.writtenDuration ?? note.duration;
      const code = ({ 4: 'w', 2: 'h', 1: 'q', 0.5: '8', 0.25: '16', 0.125: '32' })[duration];
      const written = note.writtenPitch || 'B4';
      const parts = written.match(/^([A-G])([#b]?)(-?\d+)$/);
      const key = `${parts[1].toLowerCase()}${parts[2]}/${parts[3]}`;
      const n = new VF.StaveNote({ clef: score.clef || 'treble', keys: [note.rest ? 'b/4' : key], duration: code + (note.rest ? 'r' : ''), auto_stem: true });
      n.setStyle({ fillStyle: ink, strokeStyle: ink });
      n.setLedgerLineStyle({ strokeStyle: ink });
      if (note.accidentalShown) n.addModifier(new VF.Accidental({ sharp: '#', flat: 'b', natural: 'n' }[note.accidentalShown]), 0);
      if (note.index !== null) noteMap.set(note.index, { note: n, data: note, row });
      return n;
    });
    const tupletGroups = new Map();
    notes.forEach((note, i) => {
      if (note.tuplet) {
        const id = note.tuplet.group;
        if (!tupletGroups.has(id)) tupletGroups.set(id, []);
        tupletGroups.get(id).push(vexNotes[i]);
      }
    });
    const barBeams = tupletGroups.size ? [...tupletGroups.values()].map(group => new VF.Beam(group)) : VF.Beam.generateBeams(vexNotes, { groups: [new VF.Fraction(score.timeSignature === '3/4' ? 3 : 4, 4)] });
    for (const group of tupletGroups.values()) tuplets.push(new VF.Tuplet(group, { num_notes: 3, notes_occupied: 2, bracketed: false, ratioed: false }));
    const voice = new VF.Voice({ num_beats: 4, beat_value: 4 }).setStrict(false).addTickables(vexNotes);
    beams.push(...barBeams);
    new VF.Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX() - 16);
    voice.draw(ctx, stave);
  });
  beams.forEach(beam => beam.setContext(ctx).draw());
  tuplets.forEach(tuplet => tuplet.setContext(ctx).draw());
  for (const [index, entry] of noteMap) {
    if (!entry.data.tie?.toNext) continue;
    const next = noteMap.get(index + 1);
    if (next.row === entry.row) new VF.StaveTie({ first_note: entry.note, last_note: next.note, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
    else {
      new VF.StaveTie({ first_note: entry.note, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
      new VF.StaveTie({ last_note: next.note, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
    }
  }
  if (score.ottava) {
    for (let row = 0; row < Math.ceil(bars.length / perRow); row++) {
      const entries = [...noteMap.values()].filter(n => n.row === row);
      const bracket = new VF.TextBracket({ start: entries[0].note, stop: entries.at(-1).note, text: '8', position: VF.TextBracket.Position.TOP });
      bracket.render_options.color = ink;
      bracket.setFont({ family: 'serif', size: 15 }).setContext(ctx).draw();
    }
  }
  const svg = host.querySelector('svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.style.width = '100%';
  svg.style.height = 'auto';
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `音高 ${score.notes.filter(n => !n.rest).map(n => n.pitch).join(' ')}`);
  host.dataset.pitches = score.notes.filter(n => !n.rest).map(n => n.pitch).join(' ');
  for (const { note, data: n, row } of noteMap.values()) {
    if (n.rest || n.degree === null || n.degree === undefined) continue;
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', note.getAbsoluteX() + 5);
    text.setAttribute('y', row * 188 + 174);
    text.setAttribute('fill', 'var(--accent)');
    text.setAttribute('stroke', 'none');
    text.setAttribute('font-family', 'system-ui, sans-serif');
    text.setAttribute('font-size', '16');
    text.setAttribute('font-weight', '600');
    text.setAttribute('text-anchor', 'middle');
    text.textContent = n.degree;
    svg.append(text);
  }
}

function groupScores(scores) {
  const groups = new Map();
  for (const score of scores) {
    const signature = JSON.stringify([score.notes, score.keySignature, score.timeSignature, score.ottava, score.rests, score.repeatSigns]);
    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(score);
  }
  return [...groups.values()];
}

function Notation({ score, degrees }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const host = ref.current;
    let width;
    const draw = () => {
      if (!host.clientWidth || width === host.clientWidth) return;
      width = host.clientWidth;
      drawNotation(host, score, degrees);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(host);
    return () => observer.disconnect();
  }, [score, degrees]);
  return h('div', { className: 'notation', ref });
}

const pad = n => String(n).padStart(2, '0');
const root = createRoot(app);
let keyIndex = 0, tempo = 92;
let selectedTrack = null, clipIndex = 0, playRequest = 0, retryTime = null;
const audioFiles = new Map();

function audioErrorMessage(error) {
  return error?.name === 'NotAllowedError' ? '浏览器阻止了自动播放，请再次点击试听' : '音频加载失败，请重试';
}

function selectTrack(no, notify = true) {
  const wasPlaying = !audio.paused;
  playRequest++;
  retryTime = null;
  audio.pause();
  selectedTrack = data.tracks.find(t => t.no === no) || data.tracks.find(t => t.no === defaultTrackNo);
  lastTrackNo = selectedTrack.no;
  currentHash = `#track-${selectedTrack.no}`;
  clipIndex = 0;
  audio.removeAttribute('src');
  audio.dataset.clip = selectedTrack.clips[0].file;
  audio.load();
  refresh();
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (notify) reportState();
  if (wasPlaying) toggleAudio();
}

function changeTrack(step) {
  const target = data.tracks[data.tracks.indexOf(selectedTrack) + step];
  if (target) selectTrack(target.no);
}

function button(label, Icon, action, props = {}) {
  return h(Tooltip, { content: label }, h(Button, {
    variant: 'ghost', size: 'sm', 'aria-label': label, onClick: action, ...props,
  }, h(Icon, { 'aria-hidden': true })));
}

function Topbar() {
  return h('header', { className: 'topbar' },
    h('div', { className: 'brand' },
      h('svg', { viewBox: '0 0 36 36', 'aria-hidden': true },
        h('path', { d: 'M18 1 22 13 35 13 25 21 29 34 18 26 7 34 11 21 1 13 14 13Z' }),
        h('path', { d: 'M18 1v17L1 13m17 5 17-5M18 18l11 16M18 18 7 34' })),
      h('strong', null, 'BCEG'), h('span', null, '7 · 1 · 3 · 5')),
    h(SegmentedControl, {
      label: '素材页面', value: currentMode, className: 'mode-switch',
      options: [{ value: 'tracks', label: '曲目' }, { value: 'rhythms', label: '节奏型' }],
      onValueChange: mode => renderMode(mode, { notify: true }),
    }));
}

function Collection({ track }) {
  const [open, setOpen] = useState(false);
  return h(Drawer, { open, onOpenChange: setOpen },
    h(DrawerTrigger, { asChild: true },
      h(Button, { variant: 'ghost', size: 'sm', className: 'open-list', 'aria-label': '曲目列表' },
        h(ListMusic), '曲目列表')),
    h(DrawerContent, { side: 'right', title: '原声选段', className: 'album-drawer' },
      h('div', { className: 'track-list' },
        data.tracks.map(item => h(Button, {
          key: item.no, size: 'sm', variant: 'ghost', className: 'track-choice',
          'aria-current': item === track ? 'true' : undefined, 'data-track': item.no,
          onClick: () => { setOpen(false); if (track !== item) selectTrack(item.no); },
        }, h('span', { className: 'number' }, pad(item.no)), h('span', { className: 'track-title' }, item.title), item === track && h(Music2))))));
}

function Album({ track, playing }) {
  return h('div', { className: 'album', 'data-playing': playing || undefined },
    h('div', { className: 'vinyl', 'aria-hidden': true },
      h('div', { className: 'label' },
        h('span', null, 'BCEG'), h('i'), h('small', null, `PCCG-01716   ·   ${pad(track.no)}`))),
    h('div', { className: 'jacket' },
      h('div', { className: 'spine', 'aria-hidden': true }, h('span', null, 'ST★RLIGHT'), h('span', null, 'PCCG-01716')),
      h('img', { src: 'demo/assets/cover.jpg', alt: '少女歌剧 TV 原声带封面', width: 390, height: 429 })));
}

function Waves({ track, time }) {
  const [cursor, setCursor] = useState(null);
  const duration = track.ostDuration;
  const position = t => `${t / duration * 100}%`;
  const clips = track.clips;
  const wave = useMemo(() => clips.map(clip => {
    const peaks = clip.waveform.split(' ').map(Number);
    const peak = Math.max(...peaks, 1);
    const points = peaks.map((n, i) => `M${i + .5} ${50 - Math.max(3, 47 * n / peak)} V${50 + Math.max(3, 47 * n / peak)}`).join('');
    return { clip, points, size: peaks.length };
  }), [track]);
  function pick(event) {
    const r = event.currentTarget.getBoundingClientRect();
    const t = (event.clientX - r.left) / r.width * duration;
    return clips.some(c => t >= c.trackT0 && t < c.trackT1) ? t : null;
  }
  function keySeek(event) {
    const index = clips.findIndex(c => time >= c.trackT0 && time < c.trackT1);
    const clip = clips[index] || clips[clipIndex];
    const delta = event.shiftKey ? 5 : 1;
    let next;
    if (event.key === 'Home') next = clips[0].trackT0;
    else if (event.key === 'End') next = clips.at(-1).trackT1 - .05;
    else if (event.key === 'ArrowRight') next = time + delta < clip.trackT1 ? time + delta : clips[clipIndex + 1]?.trackT0 ?? clip.trackT1 - .05;
    else if (event.key === 'ArrowLeft') next = time - delta >= clip.trackT0 ? time - delta : (clips[clipIndex - 1]?.trackT1 ?? clip.trackT0 + .05) - .05;
    else return;
    event.preventDefault();
    playAt(next);
  }
  return h('div', { className: 'wave-wrap' },
    h('div', {
      role: 'slider', tabIndex: 0, className: 'wave', 'aria-label': '收录片段进度',
      'aria-valuemin': 0, 'aria-valuemax': duration, 'aria-valuenow': Math.min(time, duration),
      'aria-valuetext': `${fmt(time)} / ${fmt(duration)}`, onKeyDown: keySeek,
      onPointerMove: event => setCursor(pick(event)), onPointerLeave: () => setCursor(null),
      onPointerDown: event => {
        if (event.button !== 0 || pick(event) === null) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setCursor(pick(event));
      },
      onPointerUp: event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const t = pick(event);
        if (t !== null) playAt(t);
        setCursor(null);
      },
      onPointerCancel: () => setCursor(null),
    },
    wave.map(({clip, points, size}) =>
      h('svg', { key: clip.file, className: 'clip', 'aria-hidden': true, viewBox: `0 0 ${size} 100`, preserveAspectRatio: 'none',
        style: { left: position(clip.trackT0), width: position(clip.trackT1 - clip.trackT0) } },
        h('path', { d: points }),
        h('path', { d: points, className: 'played', style: { clipPath: `inset(0 ${Math.min(100, Math.max(0, 100 * (clip.trackT1 - time) / (clip.trackT1 - clip.trackT0)))}% 0 0)` } }))),
    h('span', { className: 'playhead', style: { left: position(time) } }),
    cursor !== null && h('time', { className: 'seek', style: { left: position(cursor) } }, fmt(cursor))),
    h('div', { className: 'timescale' }, h('time', null, fmt(time)), h('time', null, fmt(duration))));
}

function Score({ group, playing, time }) {
  const score = group[0];
  const occurrences = group.flatMap(s => s.occurrences);
  const evidence = [...new Set(occurrences.map(o => o.evidence))];
  return h('article', { className: 'score', 'data-score-ids': group.map(s => s.id).join(' ') },
    h('div', { className: 'score-heading' },
      h('h2', null, keyLabel(score.key)),
      h(Button, { variant: 'ghost', size: 'sm', onClick: () => renderMode('rhythms', { hash: '#' + score.cellId, notify: true }) },
        '节奏型 ' + score.cellId, h(ArrowUpRight)),
      evidence.length === 1 && h('span', null, labels[evidence[0]])),
    h(Notation, { score, degrees: score.degrees }),
    h('div', { className: 'times' }, occurrences.map(o =>
      h(Button, {
        variant: 'ghost', size: 'sm', key: o.instanceId, className: 'time-button',
        'aria-current': playing && time >= o.trackT0 - .001 && time < o.trackT1 ? 'true' : undefined,
        'aria-label': `播放 ${fmt(o.trackT0)}，${labels[o.evidence]}`,
        onClick: () => playAt(o.trackT0),
      }, h(Play), fmt(o.trackT0), evidence.length > 1 && h('small', null, labels[o.evidence])))));
}

function Tracks({ track }) {
  const [clock, setClock] = useState(0);
  const groups = useMemo(() => groupScores(track.scores), [track]);
  useEffect(() => {
    const update = () => setClock(track.clips[clipIndex].trackT0 + audio.currentTime);
    audio.addEventListener('timeupdate', update);
    return () => audio.removeEventListener('timeupdate', update);
  }, [track]);
  const time = clock || track.clips[0].trackT0;
  const playing = !audio.paused;
  const index = data.tracks.indexOf(track);
  return h(Fragment, null,
    h('section', { className: 'deck', 'aria-label': '原声选段' },
      h(Album, { track, playing }),
      h('div', { className: 'song' },
        h('div', { className: 'track-meta' }, h('span', null, `TRACK   ${pad(track.no)}`), h('i'), `≈ ${Math.round(track.tempo)} BPM${track.meter ? ' · ' + track.meter : ''}`),
        h('h1', { className: track.title.length > 14 ? 'long' : undefined }, track.title),
        h('p', { className: 'credit' }, '藤澤慶昌', h('span', null, ' ／ '), '加藤達也'),
        track.videoNo !== track.ostNo && h('p', { className: 'correction' }, `视频标为 ${track.videoTitle}，音频来自 OST ${track.ostNo} ${track.ostTitle}`),
        h(Waves, { track, time }),
        h('div', { className: 'controls' },
          h('div', { className: 'transport' },
            button('上一曲', SkipBack, () => changeTrack(-1), { id: 'prev-track', disabled: index === 0 }),
            button(playing ? '暂停' : '播放', playing ? Pause : Play, toggleAudio, { id: 'toggle-play', variant: 'primary', 'data-playing': playing }),
            button('下一曲', SkipForward, () => changeTrack(1), { id: 'next-track', disabled: index === data.tracks.length - 1 })),
          h('div', { className: 'jump-links' },
            h(Button, {
              variant: 'ghost', size: 'sm',
              onClick: () => {
                const sheet = document.querySelector('.score-list');
                sheet.focus({ preventScroll: true });
                sheet.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
              },
            }, h(Music2), groups.length ? '谱例' : '候选'),
            h(Collection, { track }))),
        h('div', { className: 'audio-status', role: 'status' }))),
    h('section', { className: 'score-list', tabIndex: -1, 'aria-label': '谱例与动机' },
      groups.map(group => h(Score, { group, key: group[0].id, time, playing })),
      !groups.length && h('article', { className: 'score candidates' },
        h('h2', null, '音频候选'),
        track.candidates.length ? track.candidates.map(c => h(Button, {
          variant: 'ghost', size: 'sm', className: 'candidate', key: c.trackT0, onClick: () => playAt(c.trackT0),
        }, h(Play), fmt(c.trackT0), keyLabel(c.key), '匹配分 ' + c.score.toFixed(3))) : h('p', null, '未检出达到阈值的候选'))));
}

async function playAt(time) {
  if (!selectedTrack) return;
  const i = selectedTrack.clips.findIndex(c => time >= c.trackT0 && time < c.trackT1);
  if (i < 0) throw new Error('时刻不在收录片段内');
  const clip = selectedTrack.clips[i];
  const request = ++playRequest;
  const status = document.querySelector('.audio-status');
  retryTime = time;
  if (status) status.textContent = '正在加载音频…';
  audio.pause();
  if (!audioFiles.has(clip.file)) {
    audioFiles.set(clip.file, fetch(clip.file).then(response => {
      if (!response.ok) throw new Error(String(response.status));
      return response.blob();
    }).then(blob => URL.createObjectURL(blob)).catch(error => {
      audioFiles.delete(clip.file);
      throw error;
    }));
  }
  try {
    const url = await audioFiles.get(clip.file);
    if (request !== playRequest) return;
    clipIndex = i;
    if (audio.src !== url) {
      audio.src = url;
      audio.dataset.clip = clip.file;
    }
    audio.currentTime = Math.max(0, time - clip.trackT0);
    await audio.play();
    if (request !== playRequest) return;
    retryTime = null;
    if (status) status.textContent = '';
    refresh();
  } catch (error) {
    if (request !== playRequest) return;
    if (audio.error && audio.dataset.clip === clip.file) {
      audioFiles.delete(clip.file);
      URL.revokeObjectURL(audio.src);
      audio.removeAttribute('src');
      audio.load();
    }
    if (status) status.textContent = audioErrorMessage(error);
  }
}
function toggleAudio() {
  if (!selectedTrack) return;
  if (retryTime !== null || !audio.getAttribute('src')) playAt(retryTime ?? selectedTrack.clips[clipIndex].trackT0);
  else if (audio.paused) {
    const clip = selectedTrack.clips[clipIndex];
    playAt(audio.ended ? clip.trackT0 : Math.min(clip.trackT0 + audio.currentTime, clip.trackT1 - .001));
  }
  else audio.pause();
}
audio.addEventListener('ended', async () => {
  if (selectedTrack && clipIndex + 1 < selectedTrack.clips.length) {
    await playAt(selectedTrack.clips[clipIndex + 1].trackT0);
  }
  refresh();
});
for (const event of ['play', 'pause', 'loadedmetadata']) audio.addEventListener(event, refresh);

let context, master, delay, feedback, soundOn = true;
addEventListener('message', event => {
  if (event.source !== window.parent || event.origin !== location.origin || event.origin === 'null' || event.data?.type !== 'motion:sound') return;
  soundOn = !!event.data.on;
  audio.muted = !soundOn;
  if (master) master.gain.value = soundOn ? .25 : 0;
});
let oscillators = [], synthTimer, synthPlaying = false, lastCell = null, synthRequest = 0;
function stopSynth() {
  synthRequest++;
  clearTimeout(synthTimer);
  for (const osc of oscillators) osc.stop();
  oscillators = [];
  synthPlaying = false;
  refresh();
}
function transposed(cell) {
  const shift = keyIndex > 6 ? keyIndex - 12 : keyIndex;
  const notes = cell.notes.map(note => {
    if (note.rest) return { ...note };
    const value = note.midi + shift;
    const spelling = scales[keyIndex][note.degree - 1];
    const accidental = spelling.slice(1);
    const chromatic = pc[spelling[0]] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
    const octave = Math.round((value - chromatic) / 12) - 1;
    return { ...note, midi: value, pitch: spelling + octave, writtenPitch: spelling + octave, accidentalShown: null };
  });
  const ottava = Math.max(...notes.filter(n => !n.rest).map(n => n.midi)) > 89;
  if (ottava) for (const n of notes) if (!n.rest) n.writtenPitch = n.writtenPitch.replace(/(-?\d+)$/, m => Number(m) - 1);
  const fifths = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5][keyIndex];
  return { ...cell, notes, timeSignature: cell.meter, keySignature: { fifths }, ottava: ottava ? { octaveShift: 1 } : null, rests: [] };
}
async function playCells(cells) {
  stopSynth();
  const request = synthRequest;
  const status = document.querySelector('.rhythm-controls .audio-status');
  if (status) status.textContent = '';
  try {
    if (!context) {
      context = new AudioContext();
      master = context.createGain(); master.gain.value = soundOn ? .25 : 0; master.connect(context.destination);
      delay = context.createDelay(); delay.delayTime.value = .18;
      feedback = context.createGain(); feedback.gain.value = .25;
      master.connect(delay); delay.connect(feedback); feedback.connect(delay); feedback.connect(context.destination);
    }
    if (context.state === 'suspended' && navigator.userActivation?.isActive === false) {
      throw new DOMException('', 'NotAllowedError');
    }
    await context.resume();
  } catch (error) {
    if (request === synthRequest && status) status.textContent = audioErrorMessage(error);
    return;
  }
  if (request !== synthRequest) return;
  synthPlaying = true;
  let time = context.currentTime + .03;
  const beat = 60 / tempo;
  for (const cell of cells) {
    const score = transposed(cell);
    for (const note of score.notes) {
      if (!note.rest && !note.tie.fromPrevious) {
        const gain = context.createGain();
        gain.gain.setValueAtTime(.0001, time);
        gain.gain.exponentialRampToValueAtTime(1, time + .004);
        gain.gain.exponentialRampToValueAtTime(.0001, time + .9);
        gain.connect(master);
        for (const [type, ratio, volume] of [['triangle', 1, .78], ['sine', 1.2, .22]]) {
          const osc = context.createOscillator(), mix = context.createGain();
          osc.type = type; osc.frequency.value = 440 * 2 ** ((note.midi - 69) / 12) * ratio;
          mix.gain.value = volume; osc.connect(mix); mix.connect(gain); osc.start(time); osc.stop(time + .92);
          oscillators.push(osc);
        }
      }
      time += note.duration * beat;
    }
    time += .35;
  }
  refresh();
  synthTimer = setTimeout(stopSynth, Math.max(0, (time - context.currentTime + .9) * 1000));
}

function toggleSynth(cell) {
  if (synthPlaying && (!cell || cell.id === lastCell)) {
    stopSynth();
    return;
  }
  lastCell = cell?.id ?? null;
  playCells(cell ? [cell] : data.cells);
}

function Rhythm({ cell }) {
  const score = useMemo(() => transposed(cell), [cell, keyIndex]);
  const degrees = useMemo(() => score.notes.map(n => n.degree), [score]);
  const total = score.notes.reduce((sum, n) => sum + n.duration, 0);
  const pitches = score.notes.filter(n => !n.rest).map(n => n.midi);
  const min = Math.min(...pitches), max = Math.max(...pitches);
  const playing = synthPlaying && lastCell === cell.id;
  let beat = 0;
  return h('article', { className: 'rhythm-card', id: cell.id },
    h('div', { className: 'score-heading' }, h('h2', null, cell.id), h('span', null, cell.meter)),
    h(Notation, { score, degrees }),
    h('div', { className: 'time-grid', 'aria-label': '音高与时值' }, score.notes.map((n, index) => {
      const left = beat / total * 100;
      beat += n.duration;
      const top = n.rest ? 72 : 8 + (max - n.midi) / Math.max(1, max - min) * 64;
      return h('span', { key: index, className: 'grid-note', title: `${n.rest ? '休止' : n.pitch} · ${n.duration}`,
        style: { left: left + '%', width: n.duration / total * 100 + '%', top } }, n.rest ? '休止' : null);
    })),
    h('div', { className: 'rhythm-footer' },
      h('div', { className: 'source-links' }, cell.sourceTracks.length ? cell.sourceTracks.map(no =>
        h(Button, { key: no, size: 'sm', variant: 'ghost', onClick: () => renderMode('tracks', { hash: `#track-${no}`, notify: true }) },
          pad(no) + ' ' + data.tracks.find(t => t.no === no).title, h(ArrowUpRight))) : '片头 · 片尾'),
      h(Button, { variant: 'secondary', size: 'sm', 'data-synth': cell.id, onClick: () => toggleSynth(cell) },
        h(playing ? Pause : Play), playing ? '停止' : '试听'),
      h(LinkButton, { variant: 'ghost', download: cell.id + '.mid', href: cell.midi, className: 'download' },
        h(Download), 'MIDI（C 调）')));
}

function Rhythms() {
  useLayoutEffect(() => {
    if (currentHash) document.getElementById(currentHash.slice(1))?.scrollIntoView({ block: 'start' });
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [currentHash]);
  return h('section', { className: 'rhythm-page' },
    h('div', { className: 'rhythm-controls' },
      h(Select, { label: '大调', value: String(keyIndex), onValueChange: key => { keyIndex = Number(key); stopSynth(); },
        options: keyNames.map((key, i) => ({ value: String(i), label: keyLabel(key) })) }),
      h(Slider, { className: 'tempo', label: '速度', value: tempo, min: 40, max: 200, step: 1,
        format: n => n + ' BPM', onValueChange: n => { tempo = n; stopSynth(); } }),
      h(Button, { variant: 'primary', size: 'sm', id: 'play-all', onClick: () => toggleSynth() },
        h(synthPlaying ? Pause : Play), synthPlaying ? '停止' : '全部播放'),
      h('span', { className: 'audio-status', role: 'status' })),
    h('div', { className: 'rhythm-cards' }, data.cells.map(cell => h(Rhythm, { key: cell.id, cell }))));
}

const mounted = Promise.withResolvers();

function Player() {
  useLayoutEffect(() => { mounted.resolve(); }, []);
  return h(Fragment, null, h(Topbar),
    currentMode === 'tracks' ? h(Tracks, { track: selectedTrack, key: selectedTrack.no }) : h(Rhythms));
}

function refresh() {
  root.render(h(Player));
}

function renderMode(nextMode, { hash = '', notify = false } = {}) {
  stopSynth();
  playRequest++;
  retryTime = null;
  audio.pause();
  currentMode = nextMode;
  if (nextMode === 'tracks') {
    selectTrack(Number(hash.replace(/^#track-/, '')) || lastTrackNo, false);
  } else {
    selectedTrack = null;
    currentHash = /^#R\d+$/i.test(hash) ? hash : '';
    refresh();
  }
  if (notify) reportState();
}

renderMode(currentMode, { hash: location.hash });
await mounted.promise;
demoConn = window.AtlasEmbedDemo?.connect({
  read: stateOf,
  select(target) {
    const req = validMode(target.query?.demo ?? target.id);
    if (!req) return false;
    const hash = target.hash ? `#${target.hash}` : '';
    renderMode(req, { hash, notify: false });
    return true;
  },
}) ?? null;

window.addEventListener('popstate', () => {
  if (window.AtlasEmbedDemo?.hosted) return;
  const next = validMode(new URLSearchParams(location.search).get('demo')) ?? 'tracks';
  renderMode(next, { hash: location.hash, notify: false });
});

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.target.closest('input, select, textarea, [role="slider"], [role="dialog"], [role="combobox"], [role="listbox"]')) return;
  if (event.code === 'Space' && !event.target.closest('button, a')) {
    event.preventDefault();
    if (currentMode === 'tracks') toggleAudio();
    else toggleSynth(data.cells.find(c => c.id === lastCell));
  }
  if (currentMode === 'tracks' && ['ArrowUp', 'ArrowDown'].includes(event.code)) {
    event.preventDefault();
    changeTrack(event.code === 'ArrowDown' ? 1 : -1);
  }
});
await document.fonts.ready;
await Promise.all([...document.images].map(image => image.decode()));
MotionKit.expose(MotionKit.timeline({ duration: 1, render() {} }), { title: document.title });
document.documentElement.dataset.motifReady = 'true';
