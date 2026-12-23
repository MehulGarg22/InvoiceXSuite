import type {Source,SourcePage} from './model';

export const PDF_READER_VERSION = 2;

export const isPdfSource = (source:Source) => source.file.type==='application/pdf'||/\.pdf$/i.test(source.file.name);

export function unreadablePdfPages(source:Source): SourcePage[] {
  if (source.excluded||source.duplicateOf||(source.pdfReaderVersion??0)>=PDF_READER_VERSION||!source.file.size
    ||!isPdfSource(source)) return [];
  return source.pages.filter(page=>!page.excluded&&!!page.issue&&!page.proposed&&page.recipients.every(entry=>
    !entry.excluded&&!entry.approved&&!entry.checked&&!entry.raw&&!entry.second
    &&Object.values(entry.address).every(value=>!value.trim())));
}
