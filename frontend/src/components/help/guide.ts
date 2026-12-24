export const topics = ['Bills & PDFs', 'Petitions & Hearings', 'Recoveries & Advocate Fees',
  'Client Reports & Privacy', 'Profile, Branding & Backups', 'Resolving Issues'] as const;
export type Topic = typeof topics[number];
export type Area = 'bills' | 'editor' | 'petitions' | 'recovery' | 'reports' | 'workspace';

export type GuideEntry = {
  id: string; area: Area; topic: Topic; target: string;
  title: string; where: string; answer: string; phrases: string;
  tab?: string; expand?: boolean;
};
function entry(id: string, area: Area, topic: number, target: string, title: string, where: string,
  answer: string, phrases: string, reveal?: Pick<GuideEntry, 'tab' | 'expand'>): GuideEntry {
  return { id, area, topic: topics[topic], target, title, where, answer, phrases, ...reveal };
}

export const guides = [
  entry('browse-bills','bills',0,'#main.dashboard .dashboard-controls',
    'Find a bill','Bills & Invoices → Search bills',
    'Choose New invoice / bill to start a document, or search by company, bill number, date or party. Choose a company and date range to narrow the list. Use All, Active, Draft, Issued, Paid, Void or Archived to switch views, and choose Grid or List beside Sort.',
    'search bills find invoice company filter party bill number date grid card list issued paid void active sort'),
  entry('bill-actions','bills',0,'#main.dashboard .card-actions',
    'Update, copy or print a bill','Bills & Invoices → Bill card',
    'Use Change status to mark a bill issued, paid or void. To reuse the company on a new bill, choose New bill for client. Use Print PDF for the PDF options, or open Other options for History, Duplicate and Archive or Unarchive.',
    'change status mark paid duplicate copy bill archive unarchive print pdf other options same client'),
  entry('trash','bills',0,'#main.dashboard [data-guide="trash"]',
    'Restore a deleted bill','Bills & Invoices → Trash',
    'Open Trash and choose Restore bill beside the bill you deleted. A bill stays there for 30 days unless you choose Delete permanently. A permanently deleted bill cannot be restored from Trash.',
    'deleted bill by mistake|restore deleted bill|30 days trash|recover removed invoice|undo delete|undelete|permanent deletion'),
  entry('editor-content','editor',0,'[data-guide="document-sheet"]',
    'Enter the bill details','Bill editor → Editable bill',
    'Edit names and addresses on the page. Choose Notes, Terms or Bank details in Optional sections when needed. Enter Bill # beside the title and dates or reference beside Edit Layout. On a phone or short screen, open Bill details in the toolbar. The toolbar shows the current PDF page count.',
    'issuer recipient bill details due date cover note address document number content',
    {tab:'content'}),
  entry('entries','editor',0,'[data-guide="bill-entries"]',
    'Add or reorder bill entries','Bill editor → Bill entries',
    'Choose Add row for another line of work or expense. Use Up and Down beside the row to reorder it. On smaller screens, look below the row for these buttons. Choose More for quantity, discounts or page breaks. Choose Add column for an extra column. Use Manage columns to hide, restore or delete columns.',
    'add bill row|new bill rows|bill entries|add line item|drag reorder items|rows versus columns',
    {tab:'content'}),
  entry('design','editor',0,'#bill-more-options',
    'Choose a design or brand preset','Bill editor → More options → Style & Template',
    'Choose one of the six bill templates and review the layout and typography in the preview. Save a brand preset to reuse a design on future bills.',
    'six templates design typography font layout brand preset reusable design',
    {tab:'design'}),
  entry('columns','editor',0,'[data-guide="bill-columns"]',
    'Add, rename or hide a PDF column','Bill editor → Manage columns',
    'Choose Add column beside the table. Select a heading to rename it when heading editing is enabled. Manage columns controls column visibility and deletion. Open More options, then Page options, to control dates, amount in words and contact details.',
    'add or rename columns|columns versus rows|rename column heading|toggle hide show pdf fields|extra column headings',
    {tab:'content'}),
  entry('branding','editor',4,'#bill-more-options',
    'Add a logo, signature or stamp to a bill','Bill editor → More options → Logo & Stamp',
    'Select the logo, signature or stamp on the page or open More options, then Logo & Stamp. Choose a saved image or upload a PNG or JPEG up to 2 MiB. Adjust placement and size, then check the preview. Review the confirmation before deleting a saved image that may be used on other bills.',
    'add logo signature stamp bill branding|resize logo|remove saved image|letterhead on one bill',
    {tab:'branding'}),
  entry('checks','editor',5,'#bill-more-options',
    'Check a bill or fix a blank PDF page','Bill editor → More options → Check Bill',
    'Open More options, then Check Bill, to review missing values, totals and blank-page warnings. Correct the details or adjust the design, then review the preview before exporting.',
    'pdf blank page|blank pdf pages|missing totals|export validation|pdf empty|check bill',
    {tab:'checks'}),
  entry('import','editor',0,'#bill-more-options',
    'Import an existing bill','Bill editor → More options → Import',
    'Open More options, then Import, to use a PDF, Word document or pasted text. Review the extracted details and choose the sections to apply. Attach the original separately when you want to keep a copy with the bill.',
    'import pdf word docx text|attach original|extract existing invoice|upload old bill'),
  entry('history','editor',0,'#bill-more-options',
    'Find revisions, old PDFs and attachments','Bill editor → More options → History',
    'Open More options, then History, to compare saved revisions or restore a selected revision after checking it. Look under Archived PDFs for a PDF saved to the archive, and under original attachments for files kept with the bill.',
    'where do old exported pdfs go|old exported pdfs|archived pdf|history restore revision|old saved versions|original attachments'),
  entry('preview','editor',0,'[data-guide="preview"]',
    'Review the live PDF','Bill editor → Bottom actions → Preview PDF',
    'Choose Preview PDF beside Save and Export, then use the page arrows and zoom controls to check the exported layout. Choose full screen for a larger view or Edit Bill to return to the page.',
    'live pdf preview|zoom fullscreen|pdf page arrows|mobile preview'),
  entry('save','editor',0,'.floating-editor-actions',
    'Save or export the bill','Bill editor → Save / Export',
    'Choose Save to keep your latest changes. Choose Export to prepare the PDF and use the available download or sharing options. Review the document and recipient before sending it.',
    'export button|where is export|save bill|download pdf invoice|share bill print pdf'),
  entry('conflict','editor',5,'.save-state',
    'Resolve a save conflict or recover local edits','Bill editor → Save status',
    'If the bill was changed elsewhere, open the save conflict and compare the saved copy with your edits before choosing. When available, NyayDesk restores local edits when you reopen the bill on the same browser. Keep that browser’s stored data until you have recovered and saved the edits.',
    'someone edited bill elsewhere|save conflict|lost unsaved changes|recover local edits|offline browser|edited on another device'),
  entry('petitions','petitions',1,'#main .case-filters',
    'Choose a client and review petitions','MSME Petitions → Client and filters',
    'Choose one client or All Clients. Read the case and amount totals above the register, and use Court, District, Stage or Priority only to narrow the list.',
    'choose client petitions|all clients cases|case totals principal interest|filter priority only district court stage'),
  entry('hearings','petitions',1,'.petition-row-tools',
    'Add a petition, hearing or stage update','MSME Petitions → New petition / Row actions',
    'Use New petition to enter the case details. For an existing case, choose Hearings to add the date and order remarks. Use Change stage and review the change before confirming.',
    'new petition case|add hearing|order remarks|change stage|hearing dates|judge custom field'),
  entry('petitions-print','petitions',1,'.case-register-selection',
    'Print selected petitions or a period statement','MSME Petitions → Select petitions for PDF → Print selected',
    'Choose a client, enable Select petitions for PDF, and tick the required cases. Choose Print selected, then Weekly, Monthly, Yearly or All dates. Review the columns and letterhead choices, including Name, Advocate, Logo and Mobile number, before opening Final PDF preview to download or print.',
    'print only few selected msme cases|weekly monthly yearly statement|select petitions for pdf|print register|choose cases for pdf|letterhead checkboxes'),
  entry('petitions-csv','petitions',1,'.case-toolbar-actions',
    'Download the petition spreadsheet','MSME Petitions → Download spreadsheet',
    'Choose a client and apply the filters you need. Choose Download spreadsheet to save the displayed petitions as a CSV. On smaller screens, look under More.',
    'csv|petition spreadsheet download|export cases excel'),
  entry('recovery','recovery',2,'.floating-register-actions',
    'Record payments and check the client balance','MSME Recovery → New recovery / Payments',
    'Use New recovery to add the party and amount due, then record payments through Payments on the recovery row. Clear Include in total for a payment that should not count, such as an uncredited returned cheque. Use Change status to review and confirm the new status.',
    'record payment partial recovery|remaining client balance|returned cheque|new recovery|settled change status'),
  entry('fees','recovery',2,'.recovery-print-choice',
    'Keep advocate fees out of client copies','MSME Recovery → Include 10% Advocate Fee & Balance',
    'Leave Include 10% Advocate Fee & Balance in Print / CSV off to produce a client copy. Turn it on and confirm only when preparing an office copy. Review the PDF before sharing.',
    'hide 10% advocate fee before sending pdf to client|exclude office fee|hide fee|client copy office copy|commission privacy internal charge'),
  entry('recovery-print','recovery',2,'.recovery-register-selection',
    'Print selected recoveries or a period statement','MSME Recovery → Select recoveries for PDF → Print selected',
    'Choose a client and select the recovery rows you need, or print the register. Choose Weekly, Monthly, Yearly or All dates and review the final PDF. You can also download the displayed records as a spreadsheet.',
    'print recoveries monthly|weekly yearly recovery statement|selected recoveries pdf|recovery csv spreadsheet'),
  entry('reports','reports',3,'.report-client-step',
    'Prepare a statement for one client','Client Reports → Choose your client',
    'Choose a client and statement month, then choose what to include. Review the information in Statement preview or switch to PDF file. Download the client summary when it is ready.',
    'client report statement month|choose client sections|download client summary|monthly report'),
  entry('privacy','reports',3,'.report-preview-panel',
    'Check what a client report shares','Client Reports → Statement preview',
    'The privacy check keeps out records from other clients, interest amounts and advocate fees. Review the selected sections and the PDF file before sending the report.',
    'client report privacy|exclude others interest advocate fee|safe client statement private',
    {}),
  entry('account','workspace',4,'[data-guide="account"]',
    'Change the theme or account photo','My account → Theme / Profile photo',
    'Use the account menu to choose Light, Dark or System. Open My account to add or remove your profile photo. On smaller screens, these settings are in the navigation drawer.',
    'light dark system mode|theme switch|account photo avatar profile picture'),
  entry('letterhead','workspace',4,'[data-guide="account"]',
    'Set your default letterhead','My account → My Default Profile',
    'Choose Edit profile and enter your advocate name, designation, registration number, office or home address, bank details and stamp text. Select the logo, signature and stamp you want to reuse, then save. The default applies to new bills and is offered when preparing register letterheads.',
    'where add advocate name logo signature letterhead|default profile|registration|office residence address bank|letterhead automatically new bill'),
  entry('images','workspace',5,'[data-guide="account"]',
    'Fix an image upload that failed','My account → Profile photo, or Bill editor → More options → Logo & Stamp',
    'Choose a PNG or JPEG up to 2 MiB. If the image is too large or another format, save a smaller copy in one of those formats and try again. Choose your account photo or bill branding depending on where the image should appear.',
    'image upload failed|size limit|logo too big|photo upload png jpeg 2 mib|signature unsupported format'),
  entry('clients','workspace',4,'[data-guide="clients"]',
    'Unlock Saved Company Clients','Workspace navigation → Saved Company Clients',
    'Open Saved Company Clients, choose the eye button and confirm your current sign-in password. The list stays hidden again when you close the window. In a bill, use Content → Recipient → Save client to keep a client’s details on this device.',
    'saved company clients locked asking for password|eye toggle|unlock client directory|save company from bill|why password'),
  entry('backups','workspace',4,'[data-guide="backups"]',
    'Download or restore a private backup','Workspace navigation → Bill backups',
    'Use Bill backups to download a private ZIP of bills and saved files, or choose a ZIP to review and restore. Use Petition backups or Recovery backups from their respective pages for those registers. Before restoring, review whether you are keeping existing records or replacing matching records.',
    'restore or download full backup|download backup zip|restore backup|petition recovery backups|merge replace'),
] satisfies GuideEntry[];

export const paths = { bills: '/dashboard', petitions: '/cases', recovery: '/recoveries', reports: '/reports' } as const;
export function areaFor(path: string): Area {
  if (path.startsWith('/invoices/')) return 'editor';
  if (path === paths.petitions) return 'petitions';
  if (path === paths.recovery) return 'recovery';
  if (path === paths.reports) return 'reports';
  return 'bills';
}

export const areaNames: Record<Area, string> = {
  bills: 'Bills & Invoices', editor: 'Bill Editor', petitions: 'MSME Petitions',
  recovery: 'MSME Recovery', reports: 'Client Reports', workspace: 'Workspace settings',
};
const overview = ['browse-bills','editor-content','preview','petitions','recovery','reports','letterhead','clients','backups'];
export function tourFor(area?: Area) {
  return area ? guides.filter(guide => guide.area === area) : overview.map(id => guides.find(guide => guide.id === id)!);
}

const ignored = new Set('a an and are can do for from how i in is it me my of on only or please the to what where why with you your'.split(' '));
const synonyms: Record<string, string> = {
  invoices:'bill', invoice:'bill', bills:'bill', cases:'petition', case:'petition', petitions:'petition',
  charges:'fee', fees:'fee', payments:'payment', pictures:'image', photo:'image',
  deleted:'delete', deleting:'delete', removed:'delete', recover:'restore', undeletion:'restore',
  rows:'row', columns:'column', headings:'heading', files:'file', backups:'backup',
};
function words(value: string) {
  return value.toLowerCase().normalize('NFKC').match(/[a-z0-9]+/g)
    ?.filter(word => !ignored.has(word)).map(word => synonyms[word] ?? word) ?? [];
}

export function findHelp(query: string, area: Area, topic?: Topic) {
  const pool = topic ? guides.filter(item => item.topic === topic) : guides;
  const terms = [...new Set(words(query))];
  const priority = (item: GuideEntry) => item.area !== area ? 0 :
    area === 'recovery' && (item.id === 'fees' || item.id === 'recovery-print') ? 2 : 1;
  const suggestions = [...pool].sort((a, b) => priority(b) - priority(a));
  if (!terms.length) return { entries: suggestions.slice(0, topic ? pool.length : 6), matched: true };
  const normalized = ' ' + terms.join(' ') + ' ';
  const ranked = pool.map(item => {
    const title = new Set(words(item.title));
    const keywords = new Set(words(item.phrases));
    const answer = new Set(words(item.answer));
    const phraseScore = Math.max(0, ...item.phrases.split('|').map(phrase => {
      const tokens = words(phrase);
      const pattern = ' ' + tokens.join(' ') + ' ';
      if (tokens.length < 2 || !normalized.includes(pattern)) return 0;
      return 4 + tokens.length + (normalized.startsWith(pattern) ? 3 : 0);
    }));
    const score = terms.reduce((value, word) => value + (title.has(word) ? 4 : keywords.has(word) ? 3 : answer.has(word) ? 1 : 0), phraseScore);
    return { item, score };
  }).sort((a, b) => b.score - a.score || Number(b.item.area === area) - Number(a.item.area === area));
  const best = ranked[0]?.score ?? 0;
  const hits = ranked.filter(result => result.score >= Math.max(3, best * .4)).slice(0, 5);
  return hits.length ? { entries: hits.map(result => result.item), matched: true }
    : { entries: suggestions.slice(0, 4), matched: false };
}
