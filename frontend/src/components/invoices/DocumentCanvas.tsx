import { ImagePlus } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { assetFields, assetSizeFields, type AssetKind, type Snapshot } from '../../models/invoice';
import { BillEntries } from './BillEntries';
import { companyKey, saveClient, type SavedClient } from './clientDirectory';
import { Dialog, Notice } from './Controls';
import { adjustedSize, advocate, frame, profiles } from './documentLayout';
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

export function DocumentCanvas({ owner, clients = [], clientFailure, value: s, change, images, editBranding }: Props) {
  const {design, fields, issuer, metadata: meta, template} = s;
  const grid = advocate(s);
  const profile = profiles[template];
  const dimensions = frame(s);
  const accent = design.accent === '#18344c' ? profile.accent : design.accent;
  const defaults = {logo:{width:48,height:48},signature:{width:90,height:35},stamp:{width:88,height:53}};
  const sheetStyle = {
    '--bill-width':dimensions.width + 'px', '--bill-height':dimensions.height + 'px',
    '--bill-top':design.margins.top + 'px', '--bill-right':design.margins.right + 'px',
    '--bill-bottom':design.margins.bottom + 'px', '--bill-left':design.margins.left + 'px',
    '--bill-row-pad':design.rowPadding + 'px', '--bill-gap':design.sectionGap + 'px',
    '--bill-font-size':adjustedSize(s,profile.size) + 'pt',
    '--bill-accent':accent, '--bill-shade':profile.shade, '--bill-ink':design.ink, '--bill-font':design.font,
  } as CSSProperties;
  const updateMeta = (patch: Partial<Snapshot['metadata']>) => change({...s,metadata:{...meta,...patch}});
  const updateIssuer = (patch: Partial<Snapshot['issuer']>) => change({...s,issuer:{...issuer,...patch}});
  const title = meta.documentKind === 'expense-bill' ? 'Expense Bill' : grid ? 'Invoice' : profile.title;
  const coverPlaceholder = grid ? 'Please find enclosed the ' + (meta.documentKind === 'invoice' ? 'invoice' : 'expense bill')
    + (meta.issueDate ? ', dated ' + meta.issueDate : '') + '.' : 'Cover note';

  function issuerField(label: string, key: 'designation' | 'registrationNo' | 'website' | 'mobile' | 'email' | 'residenceAddress' | 'bankDetails' | 'signOffText', multiline = false) {
    return <InlineText label={label} value={issuer[key]} multiline={multiline} maxLength={multiline ? 4000 : 300}
      change={value => updateIssuer({[key]:value})} />;
  }

  function footerNote(key: 'notes' | 'terms') {
    const label = key === 'notes' ? 'Notes' : 'Terms';
    return <InlineText label={label} value={meta[key] || s[key]} multiline maxLength={4000}
      change={value => change({...s,[key]:value,metadata:{...meta,[key]:value}})} />;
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
      <button type="button" className="bill-brand-image" aria-label={label} onClick={() => editBranding(kind)}>
        {source ? <img src={source} alt="" style={{width,height,borderRadius:isRound?'50%':0}} />
          : <><ImagePlus size={15} />{label}</>}
      </button>
    </div>;
  }

  return <article className="bill-sheet" style={sheetStyle} data-template={template} data-kind={meta.documentKind} aria-label={title}>
    <header className="bill-letterhead" data-guide="document-sheet">
      <div className="bill-issuer-heading">
        {brandImage('logo')}
        <InlineText className="bill-issuer-name" label="Business or advocate name" value={issuer.businessName || issuer.name}
          change={value => updateIssuer({businessName:value,name:value})} />
        {issuerField('Designation','designation')}
      </div>
      <div className="bill-document-heading">
        <h2>{title}</h2>
        <InlineText label="Document number" value={meta.invoiceNumber || meta.number}
          change={value => updateMeta({invoiceNumber:value,number:value})} />
      </div>
    </header>

    <div className="bill-issuer-lines">
      {fields.issuerContact && <div className="bill-contact-line">{issuerField('Issuer mobile','mobile')}{issuerField('Issuer email','email')}</div>}
      {fields.issuerAddress && <div className="bill-office-line">
        <InlineText label="Office address" value={issuer.officeAddress || issuer.address} multiline maxLength={4000}
          change={value => updateIssuer({officeAddress:value,address:value})} />
        {issuerField('Residence address','residenceAddress',true)}
      </div>}
      <div className="bill-contact-line">
        {fields.issuerContact && issuerField('Website','website')}
        {issuerField('Registration number','registrationNo')}
      </div>
    </div>

    <div className="bill-address-and-meta">
      <ClientBlock owner={owner} clients={clients} clientFailure={clientFailure} value={s} change={change} />
      <section className="bill-metadata" aria-label="Bill dates and reference">
        <label>Issue date<input type="date" value={meta.issueDate ?? ''}
          onChange={event => updateMeta({issueDate:event.target.value || null})} /></label>
        {fields.dueDate && <label>Due date<input type="date" min={meta.issueDate ?? undefined} value={meta.dueDate ?? ''}
          onChange={event => updateMeta({dueDate:event.target.value || null})} /></label>}
        <InlineText label="Reference" value={meta.reference} change={value => updateMeta({reference:value})} />
      </section>
    </div>
    <InlineText className="bill-cover" label="Cover note" value={meta.coverNote} placeholder={coverPlaceholder}
      multiline maxLength={4000} change={value => updateMeta({coverNote:value})} />
    <InlineText className="bill-section-title" label="Section heading" value={meta.sectionHeading}
      placeholder={grid ? 'Expenses' : 'Section heading'} change={value => updateMeta({sectionHeading:value})} />

    <BillEntries value={s} change={change} />

    <footer className="bill-signoff">
      {fields.notes && footerNote('notes')}
      {fields.terms && footerNote('terms')}
      {issuerField('Bank details','bankDetails',true)}
      {issuerField('Sign-off','signOffText')}
      {(issuer.businessName || issuer.name) && <p className="bill-signatory">{issuer.businessName || issuer.name}</p>}
      {brandImage('signature')}
      {brandImage('stamp')}
      <InlineText label="Stamp text" value={issuer.stampLines.join('\n')} multiline maxLength={2407}
        change={value => updateIssuer({stampLines:value ? value.split('\n').slice(0,8).map(line => line.slice(0,300)) : []})} />
    </footer>
  </article>;
}

function ClientBlock({ owner, clients, clientFailure, value: s, change }: Omit<Props, 'images' | 'editBranding'> & {clients:SavedClient[]}) {
  const {recipient,fields} = s;
  const [showClients,setShowClients] = useState(false);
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
    <InlineText className="bill-recipient-name" label="Client or company name" value={company}
      onFocus={() => setEditingCompany(hasCompany)} onBlur={() => setEditingCompany(false)} change={renameCompany} />
    {(distinctContact || addingContact) && <InlineText label="Contact person (optional)" value={recipient.clientName || recipient.name}
      onBlur={() => { if (!distinctContact) setAddingContact(false); }} change={value => {
        setAddingContact(true);
        update({organization:company,clientName:value,name:value});
      }} />}
    <InlineText label="Recipient address" value={recipient.addressLines.join('\n') || recipient.address} multiline maxLength={4000}
      change={value => {
        const lines = value ? value.split('\n') : [];
        update({address:value,addressLines:lines.length <= 10 && lines.every(line => Array.from(line).length <= 300) ? lines : []});
      }} />
    {fields.recipientContact && <>{contact('Client email','email')}{contact('Client mobile','mobile')}</>}
    <div className="bill-client-actions">
      {owner && <>
        <button type="button" aria-haspopup="dialog" onClick={() => {setQuery('');setShowClients(true);}}>Choose saved client</button>
        <button type="button" disabled={!company.trim()} onClick={() => {
          setError('');
          try { saveClient(owner,{...recipient,clientName:recipient.clientName || recipient.name}); setNotice('Client details saved on this device.'); }
          catch (error) { setError(error instanceof Error ? error.message : 'Client details could not be saved.'); }
        }}>Save client</button>
      </>}
      {(distinctContact || addingContact)
        ? <button type="button" onClick={() => {update({clientName:'',name:''});setAddingContact(false);}}>Clear contact name</button>
        : !!company.trim() && <button type="button" onClick={() => {
          update({organization:company,clientName:'',name:''});
          setAddingContact(true);
        }}>Add contact person</button>}
    </div>
    {clientFailure && <p className="muted">{clientFailure}</p>}
    <Notice message={notice} onDismiss={() => setNotice('')} />
    <Notice kind="error" message={error} onDismiss={() => setError('')} />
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
