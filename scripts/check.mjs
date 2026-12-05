import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
const failures = [];
const fail = (check, file, reason) => failures.push(`${check}: ${file}: ${reason}`);

function videoMetadata(file, size) {
  const descriptor = fs.openSync(file, 'r');
  try {
    const read = (offset, length) => {
      const bytes = Buffer.alloc(length);
      if (fs.readSync(descriptor, bytes, 0, length, offset) !== length) throw new Error('incomplete MP4 metadata');
      return bytes;
    };
    function* boxes({ start, end }) {
      for (let offset = start; offset + 8 <= end;) {
        const header = read(offset, 8);
        const next = offset + header.readUInt32BE();
        if (next < offset + 8 || next > end) throw new Error('invalid MP4 box size');
        yield { type: header.toString('ascii', 4), start: offset + 8, end: next };
        offset = next;
      }
    }
    const box = (parent, type) => {
      for (const child of boxes(parent)) {
        if (child.type === type) return child;
      }
      throw new Error(`missing MP4 box ${type}`);
    };
    for (const track of boxes(box({ start: 0, end: size }, 'moov'))) {
      if (track.type !== 'trak') continue;
      const media = box(track, 'mdia');
      if (read(box(media, 'hdlr').start + 8, 4).toString('ascii') !== 'vide') continue;
      const { start } = box(media, 'mdhd');
      const extended = read(start, 1)[0] === 1;
      const header = read(start + (extended ? 20 : 12), extended ? 12 : 8);
      const ticks = extended ? Number(header.readBigUInt64BE(4)) : header.readUInt32BE(4);
      const duration = ticks / header.readUInt32BE();
      const samples = box(box(box(media, 'minf'), 'stbl'), 'stsz');
      const frames = read(samples.start + 8, 4).readUInt32BE();
      return { duration, fps: frames / duration };
    }
    throw new Error('missing MP4 video track');
  } finally {
    fs.closeSync(descriptor);
  }
}

for (const record of git('ls-files', '--eol', '-z')) {
  const tab = record.indexOf('\t');
  const info = record.slice(0, tab);
  if (!/\battr\/-text\b/.test(info) && /(?:^|\s)[iw]\/crlf(?:\s|$)/.test(info)) {
    fail('line-endings', record.slice(tab + 1), `CRLF line endings (${info.trim().replace(/\s+/g, ' ')})`);
  }
}

for (const file of git('ls-files', '-ci', '--exclude-standard', '-z')) {
  fail('ignored-types', file, 'tracked file matches an ignore rule');
}

const entries = {};
for (const [kind, directory] of [['case', 'cases'], ['pattern', 'patterns'], ['material', 'materials']]) {
  entries[kind] = new Map(fs.readdirSync(path.join(root, 'entries', directory)).filter(name => name.endsWith('.json')).map(name => {
    const file = `entries/${directory}/${name}`;
    const entry = { ...JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')), _file: file };
    return [entry.id, entry];
  }));
}

for (const entry of entries.case.values()) {
  const demo = fs.readFileSync(path.join(root, entry.demo), 'utf8');
  if (/\bMotionKit\.mountVideo\s*\(/.test(demo)) {
    const preview = path.posix.join(path.posix.dirname(entry.demo), 'video/preview.mp4');
    const file = path.join(root, preview);
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    const declaration = demo.match(/\bconst preview\s*=\s*\{([^}]+)\}/)?.[1];
    const duration = Number(declaration?.match(/\bduration\s*:\s*([\d.]+)/)?.[1]);
    const fps = Number(declaration?.match(/\bfps\s*:\s*([\d.]+)/)?.[1]);
    if (duration !== entry.rhythm?.duration) {
      fail('video-preview', entry.demo, `duration ${duration} does not match ${entry._file} (${entry.rhythm?.duration})`);
    }
    if (!stat?.isFile() || !stat.size) fail('video-preview', preview, 'missing or empty preview');
    else {
      try {
        const actual = videoMetadata(file, stat.size);
        if (!(Math.abs(actual.duration - duration) <= 0.03 && Math.abs(actual.fps - fps) <= 0.01)) {
          fail('video-preview', preview, `MP4 is ${actual.duration}s at ${actual.fps} fps, entrypoint declares ${duration}s at ${fps} fps`);
        }
      } catch (error) {
        fail('video-preview', preview, error.message);
      }
    }
  }
  for (const id of entry.patternIds || []) {
    const pattern = entries.pattern.get(id);
    if (!pattern) fail('references', entry._file, `patternIds references missing pattern ${id}`);
    else if (!(pattern.sources || []).some(source => source.caseId === entry.id)) {
      fail('references', entry._file, `patternIds ${id} has no reciprocal sources[].caseId ${entry.id} in ${pattern._file}`);
    }
  }
}
for (const entry of entries.pattern.values()) {
  for (const { caseId } of entry.sources || []) {
    const source = entries.case.get(caseId);
    if (!source) fail('references', entry._file, `sources[].caseId references missing case ${caseId}`);
    else if (!(source.patternIds || []).includes(entry.id)) {
      fail('references', entry._file, `sources[].caseId ${caseId} has no reciprocal patternIds ${entry.id} in ${source._file}`);
    }
  }
  for (const field of ['pairsWellWith', 'conflicts']) {
    for (const id of entry.composition?.[field] || []) {
      if (!entries.pattern.has(id)) fail('references', entry._file, `composition.${field} references missing pattern ${id}`);
    }
  }
}
for (const entry of entries.material.values()) {
  for (const { kind, id } of entry.relatedEntries || []) {
    if (!entries[kind]?.has(id)) fail('references', entry._file, `relatedEntries references missing ${kind} ${id}`);
  }
}

// Files over 50 MiB fail unless the owner approved them here: [path, reason].
const oversizeAllowed = new Map([
  ['demos/cases/pdoom-video/video/preview.mp4', '1080p 预渲染成片（p5.brush 无法实时播放）'],
]);
const maxBytes = 50 * 1024 * 1024;
const notes = [];
for (const file of new Set(git('ls-files', '--cached', '--others', '--exclude-standard', '-z'))) {
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute)) continue;
  const { size } = fs.statSync(absolute);
  if (size <= maxBytes) continue;
  const reason = `${size} bytes exceeds ${maxBytes} bytes (50 MiB)`;
  if (oversizeAllowed.has(file)) notes.push(`file-size: ${file}: ${reason} (allowed: ${oversizeAllowed.get(file)})`);
  else fail('file-size', file, reason);
}
if (notes.length) console.warn(notes.join('\n'));

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  const count = Object.values(entries).reduce((total, list) => total + list.size, 0);
  console.log(`PASS: ${count} entries; line endings, ignored tracked files, entry references, video previews and file sizes are valid.`);
}
