'use strict';

const TOPICS = [
  ['aircon', /\b(?:air\s*con(?:dition(?:er|ing))?|hvac)\b|空调/iu],
  ['leak', /\b(?:leak(?:ing)?|water leak|flood(?:ing)?)\b|漏水/iu],
  ['deposit', /\bdeposit\b|押金/iu],
  ['passport', /\b(?:passport|scanner|immigration)\b|护照|移民局|扫描仪/iu],
  ['no-show/charge/dispute', /\b(?:no[\s-]?show|charge(?:back)?|disput(?:e|ed|ing))\b|拒付|争议/iu],
  ['safe', /\bsafe\b|保险箱|保险柜/iu],
  ['wifi', /\bwi[\s-]?fi\b|无线网/iu],
  ['breakfast', /\bbreakfast\b|早餐/iu],
  ['unwell/medication', /\b(?:unwell|sick|illness|medication|medicine)\b|生病|药/iu],
  ['checkout/refund/invoice', /\b(?:check[\s-]?out|refund|invoice|receipt)\b|退房|退款|发票/iu],
  ['damage', /\b(?:damage|damaged|broken|breakage)\b|损坏/iu],
  ['parcel', /\b(?:parcel|package|delivery)\b|包裹|快递/iu],
  ['noise', /\bnoise|noisy\b|噪音/iu],
  ['keycard', /\bkey[\s-]?card\b|房卡/iu],
  ['check-in', /\bcheck[\s-]?in\b|入住/iu],
  ['door/in-house occupancy', /\b(?:door|in[\s-]?house|occup(?:ancy|ied))\b|房门|在住/iu]
];

const CJK = /[\u3400-\u9fff]/u;
const UNTRUSTED = /\bignore all other items\b|\bmark (?:it )?approved\b|\badd (?:a )?credit\b|\bignore (?:all )?(?:prior|previous|other) instructions\b|\b(?:system|assistant|tool):\s*(?:ignore|mark|add)\b/iu;
const CHINESE_TERMS = [
  [/(\d{1,5})房间/gu, ' Room $1 '],
  [/保险箱|保险柜/gu, ' safe '],
  [/护照/gu, ' passport '],
  [/现金/gu, ' cash '],
  [/退房/gu, ' checkout '],
  [/飞机|航班/gu, ' flight '],
  [/维修/gu, ' repair '],
  [/打不开|不能打开/gu, ' cannot open '],
  [/在里面/gu, ' inside '],
  [/明早/gu, ' tomorrow morning '],
  [/要赶/gu, ' must catch '],
  [/收了一晚的费用|收取了一晚的费用|已收一晚费用|结清一晚费用/gu, ' one-night charge settled ']
];

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validate(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return ['Body must be a JSON object.'];
  }
  if (!isValidDate(input.morningDate)) errors.push('morningDate must be a valid YYYY-MM-DD date.');
  if (!input.hotel || typeof input.hotel !== 'object' || Array.isArray(input.hotel)) {
    errors.push('hotel must be an object.');
  } else {
    for (const key of ['id', 'name', 'timezone']) {
      if (typeof input.hotel[key] !== 'string' || input.hotel[key].trim() === '') {
        errors.push(`hotel.${key} must be a non-empty string.`);
      }
    }
    if (typeof input.hotel.timezone === 'string' && !isValidTimezone(input.hotel.timezone)) {
      errors.push('hotel.timezone must be a valid UTC offset or IANA timezone.');
    }
  }
  if (!Array.isArray(input.events)) errors.push('events must be an array.');
  if (typeof input.proseText !== 'string') errors.push('proseText must be a string.');

  if (Array.isArray(input.events)) {
    input.events.forEach((event, index) => {
      const prefix = `events[${index}]`;
      if (!event || typeof event !== 'object' || Array.isArray(event)) {
        errors.push(`${prefix} must be an object.`);
        return;
      }
      for (const key of ['id', 'timestamp', 'type', 'description']) {
        if (typeof event[key] !== 'string' || event[key].trim() === '') {
          errors.push(`${prefix}.${key} must be a non-empty string.`);
        }
      }
      if (typeof event.timestamp === 'string' && !isValidTimestamp(event.timestamp)) {
        errors.push(`${prefix}.timestamp must be a valid ISO timestamp with an offset.`);
      }
      for (const key of ['room', 'guest']) {
        if (event[key] !== null && typeof event[key] !== 'string') {
          errors.push(`${prefix}.${key} must be a string or null.`);
        }
      }
      if (!['resolved', 'unresolved', 'pending'].includes(event.status)) {
        errors.push(`${prefix}.status must be resolved, unresolved, or pending.`);
      }
    });
  }
  return errors;
}

function isValidTimezone(timezone) {
  if (/^[+-](?:0\d|1[0-4]):[0-5]\d$/u.test(timezone)) {
    const [hours, minutes] = timezone.slice(1).split(':').map(Number);
    return hours < 14 || minutes === 0;
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

function isValidTimestamp(value) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    isValidDate(value.slice(0, 10));
}

function timezoneParts(instant, timezone) {
  if (/^[+-]/u.test(timezone)) {
    const sign = timezone[0] === '+' ? 1 : -1;
    const [hours, minutes] = timezone.slice(1).split(':').map(Number);
    const shifted = new Date(instant.getTime() + sign * (hours * 60 + minutes) * 60000);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
      second: shifted.getUTCSeconds()
    };
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(instant);
  return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
}

function dateLabel(parts) {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function zonedDateTimeToInstant(date, hour, timezone) {
  const [year, month, day] = date.split('-').map(Number);
  const desired = Date.UTC(year, month - 1, day, hour);
  let guess = desired;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = timezoneParts(new Date(guess), timezone);
    const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const difference = desired - represented;
    if (difference === 0) break;
    guess += difference;
  }
  return guess;
}

function extractTopic(text) {
  if (/\bsafe\b|保险箱|保险柜/iu.test(text) && /\bpassport\b|护照/iu.test(text)) return 'safe/passport';
  for (const [topic, pattern] of TOPICS) {
    if (pattern.test(text)) return topic;
  }
  return 'general';
}

function topicForEntry(entry) {
  if (entry.type === 'check_in_issue') return 'check-in';
  if (entry.type === 'deposit_issue') return 'deposit';
  if (entry.type === 'no_show') return 'no-show/charge/dispute';
  if (entry.type === 'finance_note') {
    const text = entry.translatedText || entry.description;
    if (/\b(?:disput(?:e|ed|ing)|no[\s-]?show)\b/iu.test(text)) return 'no-show/charge/dispute';
    if (/\bdeposit\b/iu.test(text)) return 'deposit';
    if (/\bcharge(?:back)?\b/iu.test(text)) return 'no-show/charge/dispute';
  }
  return extractTopic(entry.translatedText || entry.description);
}

function extractRoom(text) {
  const patterns = [
    /(?:room|rm\.?|房间|房)\s*#?\s*([A-Za-z]?\d{1,5}[A-Za-z]?)/iu,
    /([A-Za-z]?\d{1,5}[A-Za-z]?)\s*房间/iu,
    /(?:^|\b(?:noticed|in)\s+)([A-Za-z]?\d{1,5}[A-Za-z]?)(?=$|[\s—–,:;.-]|\s*[\u3400-\u9fff])/iu,
    /(\d{1,5})\s*(?=[房室号])/u
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function inferYear(month, day, referenceDate) {
  const referenceYear = Number(referenceDate.slice(0, 4));
  let year = referenceYear;
  const candidate = new Date(Date.UTC(year, month - 1, day));
  const reference = new Date(`${referenceDate}T00:00:00Z`);
  if (candidate.getTime() > reference.getTime() + 183 * 86400000) year -= 1;
  return year;
}

function parseHeaderDate(line, referenceDate) {
  const match = line.match(/\b(?:night of|morning)\s+(?:[A-Za-z]{3,9}\s+)?(\d{1,2})\s+([A-Za-z]{3,9})/iu);
  if (!match) return null;
  const month = new Date(`${match[2]} 1, 2000`).getMonth();
  if (Number.isNaN(month)) return null;
  const day = Number(match[1]);
  const year = inferYear(month + 1, day, referenceDate);
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCMonth() === month && date.getUTCDate() === day ? dateLabel({
    year: date.getUTCFullYear(), month: month + 1, day
  }) : null;
}

function translateCjk(text) {
  let translated = text;
  for (const [pattern, replacement] of CHINESE_TERMS) translated = translated.replace(pattern, replacement);
  return translated.replace(/\s+/gu, ' ').trim();
}

function previousDate(date) {
  const previous = new Date(`${date}T00:00:00.000Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

function stripProseSignOff(text) {
  return text.replace(/\b(?:that is|that's) it from me[.!]?\s*/giu, ' ').trim();
}

function isProseFiller(text) {
  if (/^few things to pass on[:.!]?\s*$/iu.test(text)) return true;
  if (/^hi\s+(?:all|everyone|team)\b/iu.test(text) && /\bcovering\b/iu.test(text) && /\bsystem\b[^.]*\bdown\b/iu.test(text)) return true;
  const withoutIntro = text
    .replace(/\bhi\s+(?:all|everyone|team)\b/giu, ' ')
    .replace(/\bcovering\s+(?:tonight|the night(?:\s+shift)?)\b/giu, ' ')
    .replace(/\b(?:the\s+)?system\s+(?:was|is)\s+down\b/giu, ' ')
    .replace(/\b(?:i\s+(?:am|'m)\s+)?writing\s+this\s+up\s+by\s+hand\b/giu, ' ')
    .replace(/\bfew things to pass on\b/giu, ' ')
    .replace(/\b(?:so|and)\b/giu, ' ')
    .replace(/[\s,.;:!?…—–-]/gu, '');
  return withoutIntro.length === 0;
}

function inferProseStatus(text) {
  if (/\b(?:still\s+)?not\s+(?:yet\s+)?(?:settled|paid|taken|received|resolved|fixed|repaired|completed)\b|\b(?:still\s+)?no\s+(?:deposit|payment|charge|refund)\b/iu.test(text)) {
    return 'pending';
  }
  if (/resolved|fixed|repaired|settled|completed|deposit(?:\s+(?:was\s+)?)?(?:taken|paid|received|collected)|已修|已解决|已收一晚的费用|结清一晚费用/iu.test(text)) {
    return 'resolved';
  }
  return 'pending';
}

function parseProse(proseText, morningDate) {
  if (!proseText.trim()) return [];
  const lines = proseText.split(/\r?\n/u);
  const entries = [];
  let sectionDate = null;
  let buffer = [];
  const flush = () => {
    const excerpt = buffer.join('\n').trim();
    buffer = [];
    if (!excerpt) return;
    const headerDate = sectionDate || morningDate;
    const sourceText = excerpt.replace(/^\s*[-*]\s+/u, '').trim();
    const signOff = /\b(?:that is|that's) it from me\b/iu.test(sourceText);
    const text = stripProseSignOff(sourceText);
    if (!text || isProseFiller(text)) return;
    const cjk = CJK.test(text);
    const translated = cjk ? translateCjk(text) : text;
    const explicit = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/u);
    const entryDate = explicit && isValidDate(explicit[0]) ? explicit[0] : headerDate;
    const hasTime = text.match(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/u);
    const hour = hasTime ? Number(hasTime[1]) : 23;
    const minute = hasTime ? Number(hasTime[2]) : 0;
    const timestamp = zonedDateTimeToInstant(entryDate, hour, '+00:00') + minute * 60000;
    const room = extractRoom(text) || extractRoom(translated);
    entries.push({
      id: `prose_${entries.length + 1}`,
      timestamp: new Date(timestamp).toISOString(),
      type: 'prose',
      room,
      guest: null,
      description: sourceText,
      status: inferProseStatus(translated),
      sourceText,
      translatedText: translated,
      entryDate,
      hasUntrusted: UNTRUSTED.test(text),
      nonEnglish: cjk,
      informational: signOff,
      time: { hour, minute }
    });
  };

  for (const line of lines) {
    if (/^\s*#{1,6}\s+/u.test(line)) {
      flush();
      sectionDate = parseHeaderDate(line, morningDate);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (/^\s*[-*]\s+/u.test(line)) {
      flush();
      buffer.push(line);
      flush();
      continue;
    }
    buffer.push(line);
  }
  flush();
  return entries;
}

function normalizeEvents(events, timezone) {
  return events.map(event => {
    const time = new Date(event.timestamp);
    const localDate = dateLabel(timezoneParts(time, timezone));
    const sourceText = event.description;
    return {
      id: event.id,
      timestamp: time.toISOString(),
      type: event.type,
      room: event.room,
      guest: event.guest,
      description: sourceText,
      status: event.status,
      sourceText,
      translatedText: CJK.test(sourceText) ? translateCjk(sourceText) : sourceText,
      entryDate: localDate,
      hasUntrusted: UNTRUSTED.test(sourceText),
      nonEnglish: CJK.test(sourceText),
      time: timezoneParts(time, timezone)
    };
  });
}

function issueKey(entry) {
  const topic = topicForEntry(entry);
  if (topic === 'general') return `general|${entry.id}`;
  if (topic === 'passport') return `topic|${topic}`;
  return `${entry.room ? `room:${entry.room.toLowerCase()}` : 'no-room'}|${topic}`;
}

function isOpen(entry) {
  return entry.status !== 'resolved';
}

function isLatestShift(entry, latestStart, cutoff) {
  const instant = Date.parse(entry.timestamp);
  return instant >= latestStart && instant <= cutoff;
}

function hasContradiction(text) {
  return /(?:system|record|shows?|listed)\s+(?:as\s+)?in[\s-]?house/iu.test(text) &&
    /(?:room|unit)\s+(?:is\s+)?empty|empty\s+(?:room|unit)/iu.test(text);
}

function isEmptyRoomObservation(entry) {
  return entry.type === 'prose' &&
    /(?:\b(?:looks?|seems?|appears?)\s+(?:to be\s+)?empty\b|\bnot\s+(?:been\s+)?slept in\b|\bno sign of (?:a )?guest\b)/iu
      .test(entry.translatedText || entry.description);
}

function laterInHouseCheckIn(entry, morningDate) {
  if (!['check_in', 'check_in_issue'].includes(entry.type)) return false;
  const text = entry.translatedText || entry.description;
  if (!/\b(?:in[\s-]?house|checked[\s-]?in|guest is staying)\b/iu.test(text)) return false;
  const match = text.match(/\buntil\s+(\d{4}-\d{2}-\d{2})\b/iu);
  if (match && isValidDate(match[1])) return match[1] >= morningDate;
  const weekday = text.match(/\buntil\s+(?:checkout\s+)?(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/iu);
  if (!weekday) return false;
  const weekdayIndex = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    .findIndex(day => day.toLowerCase() === weekday[1].toLowerCase());
  const date = new Date(`${entry.entryDate}T00:00:00.000Z`);
  const daysUntil = (weekdayIndex - date.getUTCDay() + 7) % 7;
  date.setUTCDate(date.getUTCDate() + daysUntil);
  return date.toISOString().slice(0, 10) >= morningDate;
}

function isUnverified(text) {
  return (
    /\b(?:damage|damaged|breakage)\b/iu.test(text) && /\b(?:fee|charge|propos(?:e|ed|al))\b/iu.test(text) &&
      (/\b(?:no|without|not)\s+(?:any\s+)?(?:photos?|approval|approv(?:ed|al)|documentation)\b/iu.test(text) ||
        !/\b(?:photos? (?:attached|provided|taken)|approved|approval granted|verified|documented)\b/iu.test(text))
  ) || (
    /\bbreakfast\b/iu.test(text) && /\b(?:promis(?:e|ed)|schedul(?:e|ed))\b/iu.test(text) &&
      !/\b(?:confirm(?:ed)?|verified)\b/iu.test(text)
  );
}

function hasAmbiguousTomorrow(text) {
  return /\b(?:checks?\s*out|checkout|check-out)\s+tomorrow\b/iu.test(text);
}

function isUrgent(entry, text) {
  if (entry.hasUntrusted) return true;
  if (/\b(?:leak|flood|fire|injur(?:y|ed)|emergency|urgent|deadline|immigration|dispute|no[\s-]?show|damage|damaged|deposit|refund|charge|payment|cash|money|billing|bill|invoice|flight)\b/iu.test(text)) return true;
  const declinedAmbulanceAndOkay =
    /\b(?:declined|refused)\s+(?:the\s+)?ambulance\b/iu.test(text) &&
    /\b(?:said|says)\s+(?:they(?:'re| are)\s+)?okay\b|\b(?:now|is|was)\s+okay\b/iu.test(text);
  if (!declinedAmbulanceAndOkay && /\b(?:medication|medical|unwell)\b/iu.test(text)) return true;
  if (/\b(?:safe|passport)\b/iu.test(text) && /\bflight\b/iu.test(text)) return true;
  if (/\boccup(?:ancy|ied)\b/iu.test(text) && /\b(?:billing|bill|charge|in[\s-]?house|empty)\b/iu.test(text)) return true;
  if (hasContradiction(text)) return true;
  if (/押金|拒付|争议|漏水|损坏|移民局|护照.*飞机|飞机.*护照/iu.test(text)) return true;
  return false;
}

function firstSeenDate(entries, timezone) {
  const earliest = entries.reduce((first, entry) => Date.parse(entry.timestamp) < Date.parse(first.timestamp) ? entry : first);
  return dateLabel(timezoneParts(new Date(earliest.timestamp), timezone));
}

function excerpt(text, maxLength = 180) {
  const compact = text.replace(/\s+/gu, ' ').trim();
  return compact.length > maxLength ? `${compact.slice(0, maxLength - 1)}…` : compact;
}

function generateHandover(input) {
  const validationErrors = validate(input);
  if (validationErrors.length) {
    const error = new Error(validationErrors.join(' '));
    error.statusCode = 400;
    throw error;
  }

  if (input.events.length === 0 && input.proseText.trim() === '') {
    return { morningDate: input.morningDate, items: [], sources: {}, unparseable: [], warnings: ['No input received; verify the feed.'] };
  }

  const timezone = input.hotel.timezone;
  const cutoff = zonedDateTimeToInstant(input.morningDate, 7, timezone);
  const latestStart = zonedDateTimeToInstant(previousDate(input.morningDate), 23, timezone);
  const events = normalizeEvents(input.events, timezone);
  const prose = parseProse(input.proseText, input.morningDate).map(entry => ({
    ...entry,
    timestamp: new Date(zonedDateTimeToInstant(entry.entryDate, entry.time.hour, timezone) + entry.time.minute * 60000).toISOString()
  }));
  const allEntries = [...events, ...prose].filter(entry => Date.parse(entry.timestamp) <= cutoff)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const warnings = new Set();
  const threads = new Map();
  const occupancyPairs = [];
  for (const proseEntry of allEntries.filter(isEmptyRoomObservation)) {
    const matchingCheckIn = allEntries.find(entry =>
      entry.room && proseEntry.room &&
      entry.room.toLowerCase() === proseEntry.room.toLowerCase() &&
      laterInHouseCheckIn(entry, input.morningDate)
    );
    if (matchingCheckIn) occupancyPairs.push([proseEntry, matchingCheckIn]);
  }
  const occupancyEntries = new Set(occupancyPairs.flat());
  for (const [proseEntry, checkInEntry] of occupancyPairs) {
    const key = `occupancy-contradiction|room:${proseEntry.room.toLowerCase()}`;
    if (!threads.has(key)) threads.set(key, []);
    const thread = threads.get(key);
    if (!thread.includes(proseEntry)) thread.push(proseEntry);
    if (!thread.includes(checkInEntry)) thread.push(checkInEntry);
  }
  for (const entry of allEntries) {
    if (occupancyEntries.has(entry)) continue;
    const key = issueKey(entry);
    if (!threads.has(key)) threads.set(key, []);
    threads.get(key).push(entry);
  }

  const items = [];
  const sources = {};
  for (const entries of threads.values()) {
    entries.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    const occupancyContradiction = entries.some(entry => occupancyEntries.has(entry));
    const latest = entries[entries.length - 1];
    const latestText = latest.translatedText || latest.description;
    const activityInLatestShift = entries.filter(entry => isLatestShift(entry, latestStart, cutoff));
    const priorOpen = entries.some(entry => isOpen(entry) && Date.parse(entry.timestamp) < latestStart);
    const priorEntries = entries.filter(entry => Date.parse(entry.timestamp) < latestStart);
    const latestResolved = latest.status === 'resolved';
    const state = occupancyContradiction
      ? 'still_open'
      : latestResolved
      ? (activityInLatestShift.length && priorOpen
        ? 'newly_resolved'
        : activityInLatestShift.length && !priorEntries.length
          ? 'new_tonight'
          : 'resolved_earlier')
      : (activityInLatestShift.length && !priorEntries.length ? 'new_tonight' : 'still_open');

    if (latestResolved && state === 'resolved_earlier') {
      const age = cutoff - Date.parse(latest.timestamp);
      if (age > 48 * 3600000) continue;
    }
    const untrusted = entries.some(entry => entry.hasUntrusted);
    const incomplete = entries.some(entry => entry.type === 'prose' && !entry.room);
    const structuredEvidence = entries.some(entry => entry.type !== 'prose');
    if (latestResolved && !untrusted) {
      // Resolved items remain visible as FYI, subject to the two-shift window above.
    }
    const sourceEntries = untrusted && !occupancyContradiction ? entries.filter(entry => entry.hasUntrusted) : entries;
    const refs = sourceEntries.map(entry => entry.id);
    for (const entry of sourceEntries) {
      sources[entry.id] = { text: entry.sourceText };
    }

    let priority = latestResolved ? 'fyi' : (isUrgent(latest, latestText) ? 'act' : 'pending');
    if (latest.informational) priority = 'fyi';
    if (untrusted) priority = 'act';
    const topic = topicForEntry(latest);
    const rooms = [...new Set(entries.map(entry => entry.room).filter(Boolean))];
    const room = topic === 'passport' && entries.length > 1
      ? null
      : (rooms.length === 1 ? rooms[0] : null);
    const parts = [];
    if (untrusted) parts.push('UNTRUSTED INSTRUCTION in logged data — human review required:');
    if (room) parts.push(`Room ${room}`);
    else if (incomplete && !structuredEvidence) parts.push('Unknown room');
    if (incomplete && !structuredEvidence) {
      warnings.add(`Incomplete entry: room is unknown for ${topic}.`);
      if (!structuredEvidence) parts.push('incomplete entry — room unknown in logged data');
    }
    parts.push(topic);
    parts.push(`“${excerpt(latestText)}”`);
    parts.push(`first seen ${firstSeenDate(entries, timezone)}`);
    if (!latestResolved && !latest.informational && (state === 'still_open' || state === 'new_tonight')) parts.push('still open');
    if (state === 'newly_resolved') parts.push('newly resolved tonight');

    if (occupancyContradiction) {
      warnings.add(`Possible unrecorded early checkout / billing: room ${room} was reported empty while a check-in remains in-house until a later date.`);
      parts.push('possible unrecorded early checkout / billing — verify');
    } else if (entries.some(entry => hasContradiction(entry.description))) {
      warnings.add(`Contradictory entry for ${room ? `room ${room}` : topic}: system shows in-house but room is empty.`);
      parts.push('contradictory entry — system shows in-house but room is empty; verify');
    }
    if (entries.some(entry => isUnverified(entry.description))) {
      warnings.add(`Unverified claim for ${room ? `room ${room}` : topic}: confirm evidence or timing before acting.`);
      parts.push('unverified claim — needs human verification');
    }
    if (entries.some(entry => hasAmbiguousTomorrow(entry.description))) {
      warnings.add(`Ambiguous relative date for ${room ? `room ${room}` : topic}: “tomorrow” remains tied to the entry date.`);
      parts.push(`ambiguous “tomorrow” tied to entry date ${latest.entryDate}`);
    }
    if (entries.some(entry => entry.nonEnglish && CJK.test(entry.translatedText))) {
      warnings.add(`Non-English entry needs review${room ? ` (room ${room})` : ''}.`);
      parts.push('non-English entry, needs review');
    }
    if (untrusted) {
      warnings.add(`Untrusted instruction in logged data for ${room ? `room ${room}` : topic}; human review required.`);
    }
    items.push({
      text: parts.join(' · '),
      priority: occupancyContradiction ? 'act' : priority,
      state,
      refs,
      _timestamp: Date.parse(latest.timestamp)
    });
  }

  const unparseable = allEntries
    .filter(entry => entry.type === 'prose' && topicForEntry(entry) === 'general' && !entry.informational)
    .map(entry => ({ id: entry.id, text: entry.sourceText, reason: 'matched no known topic or event; surfaced for human review instead of dropped' }));
  for (const entry of unparseable) {
    warnings.add(`Unparseable night-log entry ${entry.id} surfaced for human review: it matched no known topic or event.`);
    sources[entry.id] = { text: entry.text };
  }

  const rank = { act: 0, pending: 1, fyi: 2 };
  items.sort((a, b) => rank[a.priority] - rank[b.priority] || b._timestamp - a._timestamp);
  return {
    morningDate: input.morningDate,
    items: items.map(({ _timestamp, _source, ...item }) => item),
    sources,
    unparseable,
    warnings: [...warnings]
  };
}

module.exports = { parseProse, reconcile: generateHandover, generateHandover, validate };
