export type Region = { x: number; y: number; width: number; height: number };
export type Address = { name: string; street: string; city: string; district: string; state: string; pin: string; phones: string };
export type Recipient = {
  id: string; raw: string; second: string; region?: Region; address: Address; checked: boolean;
  approved: boolean; excluded: boolean; keepBoth: boolean; copies: number;
  phoneReviewed: boolean; proof?: Blob; priorReadings?: { raw: string; second: string }[];
};
export type SourcePage = { number: number; recipients: Recipient[]; excluded: boolean; rotation?: number; selection?: Region; issue?: string; preview?: Blob; proposed?: Recipient[]; proposalPreview?: Blob; proposalRotation?: number };
export type Source = { id: string; kind?: 'manual'; file: File; hash: string; status: 'queued' | 'reading' | 'ready' | 'failed' | 'cancelled'; pages: SourcePage[]; excluded: boolean; duplicateOf?: string; pdfReaderVersion?: number; progress?: string; error?: string };
export const PRINT_TEXT_SIZES = [10,12,14,16] as const;
export type PrintTextSize = typeof PRINT_TEXT_SIZES[number];
export const LABEL_PAPER_SIZES = ['a4','envelope-4x9'] as const;
export type LabelPaperSize = typeof LABEL_PAPER_SIZES[number];
export type LabelLayout = { rows: number; columns: number; fontSize?: PrintTextSize; paperSize?: LabelPaperSize };
export type Batch = { id: string; title: string; sender: Address; senderChoice?: string; senderConfirmed: boolean; sources: Source[]; spacious: boolean; labelLayout?: LabelLayout };

export const isUploadedSource = (source:Source) => source.kind!=='manual';

export const blankAddress = (): Address => ({name:'', street:'', city:'', district:'', state:'', pin:'', phones:''});
export const newRecipient = (raw = '', second = '', region?: Region): Recipient => ({
  id: crypto.randomUUID(), raw, second, region, address: parseAddress(raw),
  checked: false, approved: false, excluded: false, keepBoth: false, copies: 1, phoneReviewed: false,
});
export const newBatch = (): Batch => ({ id:crypto.randomUUID(), title:'New batch', sender:blankAddress(), senderConfirmed:false, sources:[], spacious:false });

const regions = ['Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','U.P.','NCT of Delhi'];
const statePattern = new RegExp('(?:^|[ ,])(' + regions.map(value => value.replace(/\./g, '\\.').replace(/ and /g, '(?:\\s+and\\s+|\\s*&\\s*)')).join('|') + ')\\s*[,.]?$', 'i');
const phoneMarker = /\b(?:(?:ph(?:one)?|mob(?:ile)?|tel(?:ephone)?)\.?|contact)(?:\s+(?:no|number)s?\.?)?\s*[:.-]?\s*/i;
const pinPattern = /(?:\bPIN(?:\s*Code)?\s*[:.-]?\s*)?\b(\d{6})\s*$/i;
export const tableHeading = /^(?:document\s*(?:no|type)|posting\s*date|narration|opening(?:\s*balance)?|date\s+particulars|debit\s+credit)\b/i;
export const toMarker = /^\s*(?:to\s*[:,]|to\s*$|bill\s+to\s*[:,-]?|recipient\s*:|addressed\s+to\s*:)[ \t]*/i;
const clean = (value: string) => value.trim();

export function parseAddress(raw: string): Address {
  const value = blankAddress();
  const [name='', ...rest] = raw.split(/\r?\n/);
  const lines = rest.map(clean).filter(Boolean);
  value.name = clean(name);
  const street: string[] = [], phones: string[] = [];
  const structured: Partial<Pick<Address,'city'|'district'|'state'|'pin'>> = {};
  for (const line of lines) {
    const field = /^(city(?: or post office)?|district|state(?: or ut)?|pin(?: code)?)\s*:\s*(\S.*)$/i.exec(line);
    if (field) {
      const key = field[1].toLowerCase().split(' ')[0] as keyof typeof structured;
      const value=field[2].trim();
      structured[key]=key==='pin'&&/^[1-9]\d{2}\s+\d{3}$/.test(value)?value.replace(/\s+/g,''):value;
      continue;
    }
    const mark = phoneMarker.exec(line);
    const phoneText = mark ? line.slice(mark.index + mark[0].length).trim() : '';
    const explicitPhone = mark?.index===0 && /[.:]/.test(mark[0]);
    const phoneLike = /^[\d+(?]/.test(phoneText) || /^(?:unreadable|illegible)\b/i.test(phoneText);
    if (mark && (explicitPhone || phoneLike)) {
      const prefix = line.slice(0, mark.index).trim().replace(/[,;]$/, '');
      if (prefix) street.push(prefix);
      if(!/^(?:n\/?a|nil|none|[-–—]+)$/i.test(phoneText)) {
        phones.push(...phoneText.split(/[,;]|\s+\/\s+/).map(clean).filter(Boolean));
      }
      continue;
    }
    if (/^\+?\d[\d ()-]{6,}(?:\s*(?:ext\.?|x)\s*\d+)?$/.test(line) && line.replace(/\D/g,'').length >= 7) {
      phones.push(line); continue;
    }
    let rest = line;
    const hasPin = pinPattern.exec(rest);
    if (hasPin) {
      value.pin = hasPin[1];
      rest = rest.slice(0, hasPin.index).replace(/[\s,–-]+$/, '');
    }
    const place = /^(.*?)\s*\(([^)]+)\)$/.exec(rest);
    const parenthesizedState = place && statePattern.exec(place[2]);
    if (place && parenthesizedState?.index === 0) {
      value.state = parenthesizedState[1];
      rest = place[1].trim();
    }
    const state = parenthesizedState?.index === 0 ? null : statePattern.exec(rest);
    if (state) {
      value.state = state[1];
      if(!hasPin||!/^(?:new\s+)?delhi$/i.test(rest))rest = rest.slice(0, state.index).replace(/[\s,–-]+$/, '');
    }
    if ((hasPin || state || parenthesizedState?.index===0) && rest) {
      const city = /^(.*?)\s*\(([^)]+)\)$/.exec(rest);
      if (!value.city) {
        value.city = city?.[1] ?? rest;
        value.district = city?.[2] ?? '';
      } else street.push(rest);
    } else if (!hasPin && !state && parenthesizedState?.index!==0) street.push(line);
  }
  value.street = street.join('\n');
  value.phones = phones.join('\n');
  return {...value,...structured};
}

export function phoneList(value: string) { return value.split(/[\n,;]+/).map(clean).filter(Boolean); }
export function suspiciousPhones(value: string) {
  return phoneList(value).some(phone => {
    const number = phone.replace(/\s*(?:ext\.?|x)\s*\d+$/i, '');
    return !/^\+?[\d ()/-]+$/.test(number) || !/^\d{7,15}$/.test(number.replace(/\D/g, ''));
  });
}
export function missing(address: Address, sender = false) {
  return [...(!address.name.trim() ? ['Name'] : []), ...(!(sender ? address.street.trim() && address.city.trim() : address.street.trim() || address.city.trim()) ? ['Address'] : []),
    ...(!address.state.trim() ? ['State or UT'] : []), ...(!/^[1-9]\d{5}$/.test(address.pin.trim()) ? ['Six-digit Indian PIN'] : [])];
}
export const addressFields: [keyof Address, string][] = [['name','Name'],['street','Street, locality and landmark'],['city','City or post office'],['district','District'],['state','State or UT'],['pin','PIN'],['phones','Phone numbers']];
export function differentFields(entry: Recipient) {
  if (!entry.raw) return [];
  if (!entry.second.trim()) return addressFields.map(([key]) => key);
  const first = parseAddress(entry.raw), second = parseAddress(entry.second);
  return addressFields.map(([key]) => key).filter(key => {
    if (key === 'pin') return first.pin !== second.pin;
    if (key === 'phones') return JSON.stringify(phoneList(first.phones).map(digits)) !== JSON.stringify(phoneList(second.phones).map(digits));
    return first[key].replace(/\s+/g,' ').trim() !== second[key].replace(/\s+/g,' ').trim();
  });
}
const digits = (value: string) => value.replace(/\D/g, '');
export const normalize = (value: string) => value.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim();
function key(address: Address) {
  return JSON.stringify([address.name,address.street,address.city,address.district,address.state,address.pin].map(normalize)
    .concat(phoneList(address.phones).map(phone => normalize(phone).replace(/[\s().-]/g,''))));
}
export type Item = { source: Source; page: SourcePage; entry: Recipient; duplicate?: string; similar: string[] };
export function review(batch: Pick<Batch, 'sources'>) {
  const items: Item[] = [], issues: { id: string; message: string }[] = [], printed: Recipient[] = [];
  const originals = new Map<string, string>();
  for (const source of batch.sources) {
    const original = batch.sources.find(other => other.id === source.duplicateOf && !other.excluded && !other.duplicateOf);
    if (source.excluded || original) continue;
    if (source.status !== 'ready' || !source.pages.length) issues.push({id:source.id, message:'Resolve or exclude ' + source.file.name});
    for (const page of source.pages) {
      if (page.excluded) continue;
      if (!page.recipients.length) issues.push({id:source.id, message:'Review page ' + page.number + ' of ' + source.file.name});
      if (page.proposed) issues.push({id:source.id, message:'Review the retry on page ' + page.number});
      for (const entry of page.recipients) {
        const valid = missing(entry.address).length === 0;
        const exact = valid ? key(entry.address) : '';
        const duplicate = !entry.excluded && !entry.keepBoth && exact ? originals.get(exact) : undefined;
        const conflicts = items.filter(item => {
          if (item.entry.excluded || item.duplicate || item.entry.id === duplicate) return false;
          const a = item.entry.address, b = entry.address;
          return !!exact && ((normalize(a.name) === normalize(b.name) && (a.pin === b.pin || normalize(a.street) === normalize(b.street)))
            || (!!b.street && normalize(a.street) === normalize(b.street) && a.pin === b.pin)
            || phoneList(a.phones).some(x => digits(x).length >= 7 && phoneList(b.phones).some(y => digits(x) === digits(y))));
        }).map(item => item.entry.id);
        items.push({source,page,entry,duplicate,similar:conflicts});
        if (entry.excluded) continue;
        if (duplicate) {
          const conflicts = differentFields(entry);
          const phoneConflict = conflicts.includes('phones') || suspiciousPhones(entry.address.phones);
          if ((conflicts.length && !entry.checked) || (phoneConflict && !entry.phoneReviewed)) {
            issues.push({id:entry.id,message:'Check the duplicate reading for ' + entry.address.name});
          }
          continue;
        }
        if (exact && !originals.has(exact)) originals.set(exact, entry.id);
        if (!entry.approved || !valid || suspiciousPhones(entry.address.phones)) issues.push({id:entry.id, message:'Review ' + (entry.address.name || 'recipient')});
        else for (let copy = 0; copy < entry.copies; copy++) printed.push(entry);
      }
    }
  }
  return {items, issues, printed, pages:batch.sources.reduce((count, source) => count + source.pages.length, 0),
    duplicates:items.filter(item => item.duplicate).length + batch.sources.filter(source => !source.excluded && batch.sources.some(original => original.id === source.duplicateOf && !original.excluded)).length};
}
