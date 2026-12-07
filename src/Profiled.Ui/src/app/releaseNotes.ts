/**
 * Release notes come from the GitHub release body. English comes first; a translation follows a
 * `<!-- lang:xx -->` marker, usually inside a collapsed `<details>` block on the release page.
 */
export type ReleaseNoteBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] };

const languageMarker = /<!--\s*lang:([a-z]{2})\s*-->/gi;

export function selectReleaseNotes(body: string, language: string | undefined): string {
  const sections = new Map<string, string>();
  const markers = [...body.matchAll(languageMarker)];
  sections.set('en', markers.length > 0 ? body.slice(0, markers[0].index) : body);
  markers.forEach((marker, index) => {
    const end = index + 1 < markers.length ? markers[index + 1].index : body.length;
    sections.set(marker[1].toLowerCase(), body.slice(marker.index! + marker[0].length, end));
  });
  const code = (language ?? 'en').slice(0, 2).toLowerCase();
  return stripMarkup(sections.get(code) ?? sections.get('en') ?? body);
}

function stripMarkup(text: string): string {
  return text
    .replace(/<summary>[\s\S]*?<\/summary>/gi, '')
    .replace(/<\/?details[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

function inline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

export function parseReleaseNotes(text: string): ReleaseNoteBlock[] {
  const blocks: ReleaseNoteBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: inline(paragraph.join(' ')) });
    if (list?.length) blocks.push({ kind: 'list', items: list });
    paragraph = [];
    list = null;
  };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) { flush(); continue; }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) { flush(); blocks.push({ kind: 'heading', text: inline(heading[1]) }); continue; }
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) {
      if (paragraph.length) { blocks.push({ kind: 'paragraph', text: inline(paragraph.join(' ')) }); paragraph = []; }
      (list ??= []).push(inline(item[1]));
      continue;
    }
    if (list) { list[list.length - 1] += ` ${inline(line)}`; continue; }
    paragraph.push(line);
  }
  flush();
  // A link-only footer (User guide · In-app updates · Changelog) is noise inside the app.
  return blocks.filter(block => !(block.kind === 'paragraph' && /^[^.!?]*·[^.!?]*$/.test(block.text)));
}
