import { createHash, randomBytes } from 'node:crypto';

const utf8 = new TextDecoder('utf-8', { fatal: true });
const separator = /\r?\n\r?\n/;
const escapeHtml = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export function readPlainDraft(draft, threadId) {
  const message = draft.message;
  if (message?.threadId !== threadId || !message.id || !message.raw || message.raw.length > 160000) return null;
  const raw = Buffer.from(message.raw, 'base64url').toString('latin1');
  const boundary = separator.exec(raw);
  if (!boundary) return null;

  const headerLines = raw.slice(0, boundary.index).split(/\r?\n(?![ \t])/);
  const headers = new Map();
  for (const line of headerLines) {
    const match = /^([\w-]+):[ \t]*([\s\S]*)$/.exec(line);
    if (!match) return null;
    const name = match[1].toLowerCase();
    const value = match[2].replace(/\r?\n[ \t]+/g, ' ');
    if (/[\x00-\x08\x0a-\x1f\x7f]/.test(value)) return null;
    if (headers.has(name) && /^(content-|to$|cc$|bcc$|from$|subject$|in-reply-to$|references$)/.test(name)) return null;
    headers.set(name, value);
  }
  const type = headers.get('content-type') || 'text/plain';
  const transfer = (headers.get('content-transfer-encoding') || '7bit').trim().toLowerCase();
  if (!/^text\/plain(?:\s*;\s*charset\s*=\s*(?:utf-8|us-ascii|"utf-8"|"us-ascii"))?\s*$/i.test(type) ||
      ['content-disposition', 'content-id', 'content-location'].some(name => headers.has(name)) ||
      !headers.get('to') || !headers.get('in-reply-to') || !headers.has('subject')) return null;

  const encoded = raw.slice(boundary.index + boundary[0].length);
  let bytes;
  if (transfer === 'base64') {
    const compact = encoded.replace(/\s/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact) || compact.length % 4 === 1) return null;
    bytes = Buffer.from(compact, 'base64');
  } else if (transfer === 'quoted-printable') {
    bytes = Buffer.from(encoded.replace(/=\r?\n/g, '')
      .replace(/=([\da-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1');
  } else if (transfer === '7bit' || transfer === '8bit') {
    bytes = Buffer.from(encoded, 'latin1');
  } else {
    return null;
  }
  let text;
  try {
    text = utf8.decode(bytes).replace(/\r\n/g, '\n');
  } catch {
    return null;
  }
  if (!text.trim() || text.length > 12000 || /[\x00-\x08\x0b-\x1f\x7f]/.test(text)) return null;
  const revision = createHash('sha256').update(JSON.stringify([draft.id, message.id, threadId, message.raw])).digest('hex');
  return {
    draftId: draft.id, threadId, revision, text,
    subject: headers.get('subject'), to: headers.get('to'), cc: headers.get('cc') || '', bcc: headers.get('bcc') || '',
    preservedHeaders: headerLines.filter(line => !/^(content-|mime-version:)/i.test(line)),
  };
}

export function namedDraftLinks(values, allowEmpty = false) {
  if (!Array.isArray(values) || (!values.length && !allowEmpty) || values.length > 20) throw new SyntaxError();
  return values.map(link => {
    const { match, label, url } = link || {};
    if ([match, label, url].some(value => typeof value !== 'string' || !value.trim() || /[\x00-\x1f\x7f]/.test(value)) ||
        match.length > 2048 || label.length > 180 || url.length > 2048 || !/^https:\/\//i.test(url)) throw new SyntaxError();
    let destination;
    try {
      destination = new URL(url);
    } catch {
      throw new SyntaxError();
    }
    if (destination.protocol !== 'https:' || destination.username || destination.password) throw new SyntaxError();
    return { match, label, url: destination.href };
  });
}

export function replacementDraftBody(body) {
  if (body === undefined) return undefined;
  if (typeof body !== 'string' || !body.trim() || body.length > 12000) throw new SyntaxError();
  const text = body.replace(/\r\n/g, '\n');
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(text)) throw new SyntaxError();
  return text;
}

function draftPart(type, body) {
  return [
    'Content-Type: ' + type + '; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(body.replaceAll('\n', '\r\n')).toString('base64').match(/.{1,76}/g).join('\r\n'),
  ];
}

export function linkDraftBody(draft, links, text = draft.text) {
  const headers = [...draft.preservedHeaders.map(line => line.replace(/\r?\n/g, '\r\n')), 'MIME-Version: 1.0'];
  if (!links.length) {
    return Buffer.from([...headers, ...draftPart('text/plain', text)].join('\r\n'), 'latin1').toString('base64url');
  }
  const matches = links.map(link => ({ ...link, start: text.indexOf(link.match) }));
  matches.sort((a, b) => a.start - b.start);
  let end = 0;
  let plain = '';
  let html = '';
  for (const { match, label, url, start } of matches) {
    if (start < end || text.indexOf(match, start + 1) !== -1) return null;
    const preceding = text.slice(end, start);
    plain += preceding + label + ' (' + url + ')';
    html += escapeHtml(preceding) + '<a href="' + escapeHtml(url) + '">' + escapeHtml(label) + '</a>';
    end = start + match.length;
  }
  plain += text.slice(end);
  html = (html + escapeHtml(text.slice(end))).replaceAll('\n', '<br>\n');
  const boundary = 'labuta-' + randomBytes(16).toString('hex');
  const parts = [['text/plain', plain], ['text/html', '<html><body>' + html + '</body></html>']];
  const encoded = parts.flatMap(([type, body]) => ['--' + boundary, ...draftPart(type, body)]);
  return Buffer.from([
    ...headers, 'Content-Type: multipart/alternative; boundary="' + boundary + '"', '',
    ...encoded, '--' + boundary + '--', '',
  ].join('\r\n'), 'latin1').toString('base64url');
}
