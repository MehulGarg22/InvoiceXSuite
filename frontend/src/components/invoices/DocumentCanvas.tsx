import { CalendarDays, Contact, ImagePlus, Plus, Settings2, X, UserRoundPlus, UserRoundSearch, UserRoundX } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { assetFields, assetSizeFields, type AssetKind, type Snapshot } from '../../models/invoice';
import { BillEntries } from './BillEntries';
import { companyKey, saveClient, type SavedClient } from './clientDirectory';
import { DeleteDialog, Dialog, Notice } from './Controls';
import { adjustedSize, advocate, billDate, billNumber, coverText, footerCopy, frame, issuerName, profiles, role, stampLines } from './documentLayout';
import { InlineText } from './InlineText';
import type { BrandingImages } from './pdf';
import { useTimedMessage } from './useTimedMessage';

type Props = {
  owner?: string;
  clients?: SavedClient[];
  clientFailure?: string;
  value: Snapshot;
  change: (value: Snapshot) => void;
  images: BrandingImages;
  editBranding: (kind: AssetKind) => void;
};

const optionalSections = {notes:'Notes',terms:'Terms',bankDetails:'Bank details'};
type OptionalSection = keyof typeof optionalSections;

export function DocumentCanvas({ owner, clients = [], clientFailure, value: s, change, images, editBranding }: Props) {
  const {design, fields, issuer, metadata: meta, template} = s;
  const [extra,setExtra] = useState(false);
  const [openedSections,setOpenedSections] = useState<Partial<Record<OptionalSection,boolean>>>({});
  const [removeBank,setRemoveBank] = useState(false);
  const footer = footerCopy(s);
  const visibleSections = {
    notes:fields.notes && Boolean(footer.notes || openedSections.notes),
    terms:fields.terms && Boolean(footer.terms || openedSections.terms),
    bankDetails:Boolean(footer.bankDetails || openedSections.bankDetails),
  };
  const grid = advocate(s);
  const profile = profiles[template];
  const dimensions = frame(s);
  const accent = design.accent === '#18344c' ? profile.accent : design.accent;
  const defaults = {logo:{width:48,height:48},signature:{width:90,height:35},stamp:{width:88,height:53}};
  const sheetStyle = {
    '--bill-width':dimensions.width + 'pt', '--bill-height':dimensions.height + 'pt',
    '--bill-top':design.margins.top + 'pt', '--bill-right':design.margins.right + 'pt',
    '--bill-bottom':design.margins.bottom + 'pt', '--bill-left':design.margins.left + 'pt',
    '--bill-row-pad':design.rowPadding + 'pt', '--bill-gap':design.sectionGap + 'pt',
    '--bill-font-size':adjustedSize(s,profile.size) + 'pt',
    '--bill-issuer-size':adjustedSize(s,grid ? 18 : template === 'compact-freelance' ? 14 : 17) + 'pt',
    '--bill-title-size':adjustedSize(s,template === 'compact-freelance' ? 19 : 24) + 'pt',
    '--bill-section-size':adjustedSize(s,13) + 'pt',
    '--bill-accent':accent, '--bill-shade':profile.shade, '--bill-ink':design.ink, '--bill-font':design.font,
  } as CSSProperties;
  const updateMeta = (patch: Partial<Snapshot['metadata']>) => change({...s,metadata:{...meta,...patch}});
  const updateIssuer = (patch: Partial<Snapshot['issuer']>) => change({...s,issuer:{...issuer,...patch}});
  const title = meta.documentKind === 'expense-bill' ? 'Expense Bill' : grid ? 'Invoice' : profile.title;

  function issuerField(label: string, key: 'designation' | 'registrationNo' | 'website' | 'mobile' | 'email' | 'residenceAddress' | 'bankDetails', multiline = false) {
    return <InlineText label={label} value={issuer[key]} multiline={multiline} maxLength={multiline ? 4000 : 300}
      change={value => updateIssuer({[key]:value})} />;
  }

  const office = <InlineText label="Office address" value={issuer.officeAddress || issuer.address} multiline maxLength={4000}
    change={value => updateIssuer({officeAddress:value,address:value})} />;
  const numberField = <InlineText label="Document number" value={billNumber(s)}
    placeholder="Bill number" displayValue={grid ? undefined : billNumber(s) || meta.currency} change={value => updateMeta({invoiceNumber:value,number:value})} />;
  const issueDate = <BillDate label="Issue date" caption={grid ? 'Issue date' : 'Issued:'} value={meta.issueDate}
    change={value => updateMeta({issueDate:value})} />;
  const dueDate = fields.dueDate && <BillDate label="Due date" caption={grid ? 'Due date' : 'Due:'} value={meta.dueDate}
    minimum={meta.issueDate} change={value => updateMeta({dueDate:value})} />;
  const reference = <InlineText label="Reference" value={meta.reference}
    displayValue={grid ? undefined : meta.reference || s.recipient.referenceCode} change={value => updateMeta({reference:value})} />;

  function toggleSection(key: OptionalSection) {
    const enable = !visibleSections[key];
    if (key === 'bankDetails') {
      if (!enable && footer.bankDetails) { setRemoveBank(true); return; }
    } else if (enable !== fields[key]) change({...s,fields:{...fields,[key]:enable}});
    setOpenedSections(current => ({...current,[key]:enable}));
  }

  function brandImage(kind: AssetKind) {
    const size = s[assetSizeFields[kind]] ?? defaults[kind];
    const placement = design[(kind + 'Placement') as 'logoPlacement' | 'signaturePlacement' | 'stampPlacement'];
    const position = placement === 'auto' ? (grid && kind === 'logo' ? 'center' : 'left') : placement;
    const isRound = grid && kind === 'logo';
    const width = isRound ? Math.min(size.width,size.height,104) : Math.min(size.width,kind === 'logo' ? 180 : 220);
    const height = isRound ? width : Math.min(size.height,kind === 'logo' ? 104 : 96);
    const source = fields[kind] ? images[kind] : undefined;
    const label = !fields[kind] ? 'Show ' + kind : s[assetFields[kind]] ? 'Edit ' + kind : 'Add ' + kind;
    return <div className="bill-image-position" data-position={position}>
      <button type="button" className={source ? 'bill-brand-image' : 'bill-chip bill-image-tool'} aria-label={label} onClick={() => editBranding(kind)}>
        {source ? <img src={source} alt="" style={{width:width+'pt',height:height+'pt',borderRadius:isRound?'50%':0}} />
          : <><ImagePlus size={15} />{label}</>}
      </button>
    </div>;
  }

  return <>
    <section className="bill-details-bar" aria-label="Bill details">
      <h2>Bill details</h2>
      {grid && <div className="bill-tracking-fields">
        <div className="bill-labeled-field"><span>Bill number</span>{numberField}</div>
        {issueDate}{dueDate}
        <div className="bill-labeled-field"><span>Reference</span>{reference}</div>
      </div>}
      <button type="button" className="bill-chip" aria-haspopup="dialog" onClick={() => setExtra(true)}>
        <Settings2 size={16} />Other details
      </button>
    </section>
    {extra && <Dialog title="Other bill details" close={() => setExtra(false)} className="bill-inspector">
      <div className="field-grid">
        {issuerField('Registration number','registrationNo')}
        {(grid || !fields.issuerContact) && issuerField('Website','website')}
        {(!grid || !fields.issuerContact) && issuerField('Issuer mobile','mobile')}
        {!fields.issuerContact && issuerField('Issuer email','email')}
        {!fields.issuerAddress && office}
        {(!grid || !fields.issuerAddress) && issuerField('Residence address','residenceAddress',true)}
      </div>
    </Dialog>}
    <article className="bill-sheet" style={sheetStyle} data-template={template} data-kind={meta.documentKind} aria-label={title}>
      <header className="bill-letterhead" data-guide="document-sheet">
        <div className="bill-issuer-heading">
          {brandImage('logo')}
          <InlineText className="bill-issuer-name" label="Business or advocate name" value={issuerName(s)}
            change={value => updateIssuer({businessName:value,name:value})} />
          {grid ? <InlineText label="Designation" value={issuer.designation} displayValue={role(issuer.designation)}
            change={value => updateIssuer({designation:value.replace(/^\((.*)\)$/,'$1')})} /> : issuerField('Designation','designation')}
        </div>
        {!grid && <div className="bill-document-heading">
          <h2>{title}</h2>
          {numberField}
          {template === 'detailed-ledger' && <p>{meta.status.toUpperCase()} / {meta.currency}</p>}
        </div>}
      </header>

      {grid && <>
        {fields.issuerContact && <div className="bill-pdf-rule bill-contact-line">
          <div className="bill-print-pair"><strong>Mobile:</strong>{issuerField('Issuer mobile','mobile')}</div>
          <div className="bill-print-pair bill-pair-email"><strong>Email:</strong>{issuerField('Issuer email','email')}</div>
        </div>}
        {fields.issuerAddress && <div className="bill-pdf-rule bill-office-line">
          <div className="bill-print-pair"><strong>Office:</strong>{office}</div>
          <div className="bill-print-pair"><strong>Residence:</strong>{issuerField('Residence address','residenceAddress',true)}</div>
        </div>}
      </>}
      <div className={grid ? 'bill-advocate-recipient' : 'bill-address-and-meta'}>
        <ClientBlock owner={owner} clients={clients} clientFailure={clientFailure} value={s} change={change} />
        {!grid && <section className="bill-modern-meta" aria-label="Bill dates and reference">
          {issueDate}{dueDate}
          <div className="bill-print-pair"><span>Reference:</span>{reference}</div>
          {fields.issuerAddress && office}
          {fields.issuerContact && <>{issuerField('Website','website')}{issuerField('Issuer email','email')}</>}
          {fields.taxIds && issuer.taxId && <p>Tax ID: {issuer.taxId}</p>}
        </section>}
      </div>
      <InlineText className="bill-cover" label="Cover note" value={meta.coverNote} displayValue={coverText(s)}
        multiline maxLength={4000} change={value => updateMeta({coverNote:value})} />
      <InlineText className="bill-section-title" label="Section heading" value={meta.sectionHeading}
        displayValue={meta.sectionHeading || (grid ? 'Expenses' : '')} change={value => updateMeta({sectionHeading:value})} />

      <BillEntries value={s} change={change} />

      <section className="bill-optional-sections" aria-label="Optional sections">
        <h3>Optional sections</h3>
        {(Object.keys(optionalSections) as OptionalSection[]).map(key => {
          const label = optionalSections[key];
          const shown = visibleSections[key];
          const verb = shown ? key === 'bankDetails' ? 'Remove' : 'Hide' : 'Add';
          return <button key={key} type="button" className="bill-chip" title={verb + ' ' + label}
            aria-label={verb + ' ' + label} data-enabled={shown} onClick={() => toggleSection(key)}>
            {shown ? <X size={15} /> : <Plus size={15} />}{label}
          </button>;
        })}
      </section>
      {removeBank && <DeleteDialog title="Remove bank details?" name="Bank details" confirmLabel="Remove bank details" reversible
        description="The bank details will be cleared from this bill." close={() => setRemoveBank(false)}
        onConfirm={async () => {
          updateIssuer({bankDetails:''});
          setOpenedSections(current => ({...current,bankDetails:false}));
          setRemoveBank(false);
        }} />}

      <footer className="bill-signoff">
        {(['notes','terms'] as const).filter(key => visibleSections[key]).map(key => <div className="bill-labeled-field" key={key}>
          <span className="bill-micro-label">{optionalSections[key]}</span>
          {key === 'terms' && footer.terms && <strong>Terms:</strong>}
          <InlineText label={optionalSections[key]} value={meta[key] || s[key]} placeholder="Enter text"
            multiline maxLength={4000} onFocus={() => setOpenedSections(current => ({...current,[key]:true}))}
            change={value => change({...s,[key]:value,metadata:{...meta,[key]:value}})} />
        </div>)}
        {visibleSections.bankDetails && <div className="bill-labeled-field">
          <span className="bill-micro-label">Bank details</span>
          {footer.bankDetails && <strong>Bank Details:</strong>}
          <InlineText label="Bank details" value={issuer.bankDetails} multiline maxLength={4000} placeholder="Enter bank details"
            onFocus={() => setOpenedSections(current => ({...current,bankDetails:true}))}
            change={value => updateIssuer({bankDetails:value})} />
        </div>}
        <InlineText label="Sign-off" value={issuer.signOffText} placeholder="Add closing line"
          change={value => updateIssuer({signOffText:value})} />
        <p className="bill-signatory">{issuerName(s)}</p>
        {issuer.designation && <p className="bill-signatory-role">{role(issuer.designation)}</p>}
        {brandImage('signature')}
        {brandImage('stamp')}
        {fields.stamp && !s.stampAssetId && <div className="bill-stamp-copy" data-position={design.stampPlacement}>
          <InlineText label="Stamp text" value={issuer.stampLines.join('\n')} displayValue={stampLines(s).join('\n')}
            multiline maxLength={2407} change={value => updateIssuer({stampLines:value ? value.split('\n').slice(0,8).map(line => line.slice(0,300)) : []})} />
        </div>}
      </footer>
    </article>
  </>;
}

function BillDate({ label, caption, value, minimum, change }: {
  label: string; caption: string; value: string | null; minimum?: string | null; change: (value:string | null) => void;
}) {
  return <label className="bill-date-field">
    <span>{caption}</span>
    <span className="bill-date-control" data-empty={!value}>
      {!value && <span className="bill-date-placeholder" aria-hidden="true">Choose date</span>}
      <input type="date" aria-label={label} value={value ?? ''} min={minimum ?? undefined}
        onChange={event => change(event.target.value || null)} />
      <span className="bill-date-display" aria-hidden="true">{billDate(value)}</span>
      <CalendarDays className="bill-date-icon" aria-hidden="true" size={16} />
    </span>
  </label>;
}

function ClientBlock({ owner, clients, clientFailure, value: s, change }: Omit<Props, 'images' | 'editBranding'> & {clients:SavedClient[]}) {
  const {recipient,fields} = s;
  const [showClients,setShowClients] = useState(false);
  const [editingContact,setEditingContact] = useState(false);
  const [query,setQuery] = useState('');
  const [addingContact,setAddingContact] = useState(false);
  const [editingCompany,setEditingCompany] = useState(false);
  const [notice,setNotice] = useTimedMessage();
  const [error,setError] = useTimedMessage();
  const storedName = recipient.clientName.trim() || recipient.name.trim();
  const hasCompany = !!recipient.organization.trim();
  const useOrganization = hasCompany || editingCompany;
  const company = useOrganization ? recipient.organization : recipient.clientName || recipient.name;
  const distinctContact = useOrganization && !!storedName && companyKey(storedName) !== companyKey(company);
  const matchingClients = clients.filter(client => companyKey(client.name).includes(companyKey(query)));
  const update = (patch: Partial<Snapshot['recipient']>) => change({...s,recipient:{...recipient,...patch}});
  const contact = (label: string, key: 'email' | 'mobile') =>
    <InlineText label={label} value={recipient[key]} change={value => update({[key]:value})} />;

  function renameCompany(value: string) {
    if (useOrganization || (!recipient.clientName && !recipient.name)) {
      const alias = storedName && !distinctContact && !addingContact ? {clientName:value,name:value} : {};
      update({organization:value,...alias});
    } else update({clientName:value,name:value});
  }

  return <section className="bill-recipient" aria-label="Recipient">
    <h3>{advocate(s) ? 'To,' : 'Bill to'}</h3>
    <div className="bill-recipient-print" data-has-contact={distinctContact || addingContact}>
    {(distinctContact || addingContact) && <InlineText className="bill-recipient-contact" label="Contact person (optional)" value={recipient.clientName || recipient.name}
      onBlur={() => { if (!distinctContact) setAddingContact(false); }} change={value => {
        setAddingContact(true);
        update({organization:company,clientName:value,name:value});
      }} />}
    <InlineText className="bill-recipient-name" label="Client or company name" value={company}
      onFocus={() => setEditingCompany(hasCompany)} onBlur={() => setEditingCompany(false)} change={renameCompany} />
    <InlineText label="Recipient address" value={recipient.addressLines.join('\n') || recipient.address} multiline maxLength={4000}
      change={value => {
        const lines = value ? value.split('\n') : [];
        update({address:value,addressLines:lines.length <= 10 && lines.every(line => Array.from(line).length <= 300) ? lines : []});
      }} />
    {fields.recipientContact && recipient.email && contact('Client email','email')}
    {!advocate(s) && fields.taxIds && recipient.taxId && <p>Tax ID: {recipient.taxId}</p>}
    </div>
    <div className="bill-client-actions">
      <button type="button" className="bill-chip" aria-haspopup="dialog" onClick={() => setEditingContact(true)}><Settings2 size={15} />Client details</button>
      {owner && <>
        <button type="button" className="bill-chip" aria-haspopup="dialog" onClick={() => {setQuery('');setShowClients(true);}}><UserRoundSearch size={15} />Choose saved client</button>
        <button type="button" className="bill-chip" disabled={!company.trim()} onClick={() => {
          setError('');
          try { saveClient(owner,{...recipient,clientName:recipient.clientName || recipient.name}); setNotice('Client details saved on this device.'); }
          catch (error) { setError(error instanceof Error ? error.message : 'Client details could not be saved.'); }
        }}><Contact size={15} />Save client</button>
      </>}
      {(distinctContact || addingContact)
        ? <button type="button" className="bill-chip" onClick={() => {update({clientName:'',name:''});setAddingContact(false);}}><UserRoundX size={15} />Clear contact name</button>
        : !!company.trim() && <button type="button" className="bill-chip" onClick={() => {
          update({organization:company,clientName:'',name:''});
          setAddingContact(true);
        }}><UserRoundPlus size={15} />Add contact person</button>}
    </div>
    {clientFailure && <p className="muted">{clientFailure}</p>}
    <Notice message={notice} onDismiss={() => setNotice('')} />
    <Notice kind="error" message={error} onDismiss={() => setError('')} />
    {editingContact && <Dialog title="Client details" close={() => setEditingContact(false)} className="bill-inspector">
      <div className="field-grid">{contact('Client email','email')}{contact('Client mobile','mobile')}</div>
    </Dialog>}
    {showClients && <Dialog title="Choose saved client" close={() => setShowClients(false)} className="bill-client-chooser">
      <label>Find a client<input type="search" value={query} onChange={event => setQuery(event.target.value)} autoFocus /></label>
      <ul className="bill-client-list">
        {matchingClients.map(client => <li key={client.key}>
          <button type="button" onClick={() => {
            change({...s,recipient:{...client.recipient,addressLines:[...client.recipient.addressLines]}});
            setAddingContact(false);
            setShowClients(false);
            setNotice('Saved client applied.');
          }}>{client.name}</button>
        </li>)}
      </ul>
      {!matchingClients.length &&
        <p className="muted">{clients.length ? 'No matching clients.' : 'No saved clients yet.'}</p>}
    </Dialog>}
  </section>;
}
