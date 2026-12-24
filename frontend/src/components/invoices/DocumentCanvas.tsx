import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Contact, ImagePlus, PencilLine, Plus, Settings2, X, UserRoundPlus, UserRoundSearch, UserRoundX } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { assetFields, assetSizeFields, type AssetKind, type Snapshot } from '../../models/invoice';
import { BillEntries } from './BillEntries';
import { LayoutBlocks } from './BillLayout';
import { companyKey, saveClient, type SavedClient } from './clientDirectory';
import { DeleteDialog, Dialog } from './Controls';
import { adjustedSize, advocate, billAddresses, billDate, billNumber, blockAlignment, coverText, footerCopy, frame, issuerName, profiles, role, stackedLayout, stampLines } from './documentLayout';
import { InlineText } from './InlineText';
import type { BrandingImages } from './pdf';

type Props = {
  owner?: string;
  clients?: SavedClient[];
  clientFailure?: string;
  value: Snapshot;
  change: (value: Snapshot) => void;
  images: BrandingImages;
  editBranding: (kind: AssetKind) => void;
  layoutMode?: boolean;
  onClientNotice?: (message: string, kind?: 'error') => void;
};

const optionalSections = {notes:'Notes',terms:'Terms',bankDetails:'Bank details'};
type OptionalSection = keyof typeof optionalSections;

export function DocumentCanvas({ owner, clients = [], clientFailure, value: s, change, images, editBranding, layoutMode, onClientNotice }: Props) {
  const {design, fields, issuer, metadata: meta, template} = s;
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
  function toggleSection(key: OptionalSection) {
    const enable = !visibleSections[key];
    if (key === 'bankDetails') {
      if (!enable && footer.bankDetails) { setRemoveBank(true); return; }
    } else if (enable !== fields[key]) change({...s,fields:{...fields,[key]:enable}});
    setOpenedSections(current => ({...current,[key]:enable}));
  }

  function brandImage(kind: AssetKind) {
    const size = s[assetSizeFields[kind]] ?? defaults[kind];
    const position = blockAlignment(s,kind) ?? (grid && kind === 'logo' ? 'center' : 'left');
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

  const letterhead = <header className="bill-letterhead" data-guide="document-sheet"
    data-stacked={grid || template==='minimalist' || stackedLayout(s,'letterhead')}>
    <LayoutBlocks value={s} group="letterhead" items={{
      issuer:<div className="bill-issuer-heading">
        <InlineText className="bill-issuer-name" label="Business or advocate name" value={issuerName(s)}
          change={value=>updateIssuer({businessName:value,name:value})} />
        {grid ? <InlineText label="Designation" value={issuer.designation} displayValue={role(issuer.designation)}
          change={value=>updateIssuer({designation:value.replace(/^\((.*)\)$/,'$1')})} /> : issuerField('Designation','designation')}
      </div>,
      logo:brandImage('logo'),
      title:!grid && <div className="bill-document-heading">
        <h2>{title}</h2>
        <p>{billNumber(s)||meta.currency}</p>
        {template==='detailed-ledger'&&<p>{meta.status.toUpperCase()} / {meta.currency}</p>}
      </div>,
    }} />
  </header>;
  const contacts = grid && fields.issuerContact && <div className="bill-pdf-rule bill-contact-line" data-stacked={stackedLayout(s,'contacts')}>
    <LayoutBlocks value={s} group="contacts" items={{
      mobile:<div className="bill-print-pair"><strong>Mobile:</strong>{issuerField('Issuer mobile','mobile')}</div>,
      email:<div className="bill-print-pair bill-pair-email"><strong>Email:</strong>{issuerField('Issuer email','email')}</div>,
    }} />
  </div>;
  const addresses = grid && fields.issuerAddress && <div className="bill-pdf-rule bill-office-line">
    <LayoutBlocks value={s} group="addresses" items={{
      office:<div className="bill-print-pair"><strong>Office:</strong>{office}</div>,
      residence:<div className="bill-print-pair"><strong>Residence:</strong>{issuerField('Residence address','residenceAddress',true)}</div>,
    }} />
  </div>;
  const addressee = <div className={grid?'bill-advocate-recipient':'bill-address-and-meta'} data-stacked={stackedLayout(s,'addressee')}>
    <LayoutBlocks value={s} group="addressee" items={{
      recipient:<ClientBlock owner={owner} clients={clients} clientFailure={clientFailure} value={s} change={change} onClientNotice={onClientNotice} />,
      metadata:!grid && <section className="bill-modern-meta" aria-label="Bill dates and reference">
        {meta.issueDate&&<p>Issued: {billDate(meta.issueDate)}</p>}
        {fields.dueDate&&meta.dueDate&&<p>Due: {billDate(meta.dueDate)}</p>}
        {(meta.reference||s.recipient.referenceCode)&&<p>Reference: {meta.reference||s.recipient.referenceCode}</p>}
        {fields.issuerAddress&&office}
        {fields.issuerContact&&<>{issuerField('Website','website')}{issuerField('Issuer email','email')}</>}
        {fields.taxIds&&issuer.taxId&&<p>Tax ID: {issuer.taxId}</p>}
      </section>,
    }} />
  </div>;
  const cover = <InlineText className="bill-cover" label="Cover note" value={meta.coverNote} displayValue={coverText(s)}
    multiline maxLength={4000} change={value=>updateMeta({coverNote:value})} />;
  const heading = <InlineText className="bill-section-title" label="Section heading" value={meta.sectionHeading}
    displayValue={meta.sectionHeading||(grid?'Expenses':'')} change={value=>updateMeta({sectionHeading:value})} />;

  return <article className="bill-sheet" style={sheetStyle} data-template={template} data-kind={meta.documentKind} data-layout-edit={layoutMode} aria-label={title}>
      <LayoutBlocks value={s} group="header" items={{letterhead,contacts,addresses,addressee,cover,section:heading}} />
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
        <LayoutBlocks value={s} group="footer" items={{
          ...Object.fromEntries((['notes','terms'] as const).filter(key=>visibleSections[key]).map(key=>[key,
            <div className="bill-labeled-field">
              <span className="bill-micro-label">{optionalSections[key]}</span>
              {key==='terms'&&footer.terms&&<strong>Terms:</strong>}
              <InlineText label={optionalSections[key]} value={meta[key]||s[key]} placeholder="Enter text"
                multiline maxLength={4000} onFocus={()=>setOpenedSections(current=>({...current,[key]:true}))}
                change={value=>change({...s,[key]:value,metadata:{...meta,[key]:value}})} />
            </div>,
          ])),
          bank:visibleSections.bankDetails&&<div className="bill-labeled-field">
            <span className="bill-micro-label">Bank details</span>
            {footer.bankDetails&&<strong>Bank Details:</strong>}
            <InlineText label="Bank details" value={issuer.bankDetails} multiline maxLength={4000} placeholder="Enter bank details"
              onFocus={()=>setOpenedSections(current=>({...current,bankDetails:true}))} change={value=>updateIssuer({bankDetails:value})} />
          </div>,
          closing:<div className="bill-closing"><LayoutBlocks value={s} group="closing" items={{
            signOff:<InlineText label="Sign-off" value={issuer.signOffText} placeholder="Add closing line"
              change={value=>updateIssuer({signOffText:value})} />,
            signatory:<p className="bill-signatory">{issuerName(s)}</p>,
            designation:!!issuer.designation&&<p className="bill-signatory-role">{role(issuer.designation)}</p>,
            signature:brandImage('signature'),
            stamp:fields.stamp&&<div>{brandImage('stamp')}
              {!s.stampAssetId&&<div className="bill-stamp-copy" data-position={blockAlignment(s,'stamp')}>
                <InlineText label="Stamp text" value={issuer.stampLines.join('\n')} displayValue={stampLines(s).join('\n')}
                  multiline maxLength={2407} change={value=>updateIssuer({stampLines:value?value.split('\n').slice(0,8).map(line=>line.slice(0,300)):[]})} />
              </div>}
            </div>,
          }} /></div>,
        }} />
      </footer>
  </article>;
}

function directoryDetails(recipient: Snapshot['recipient']) {
  const name = recipient.clientName.trim() || recipient.name.trim();
  const organization = recipient.organization.trim();
  return {
    company: organization || name,
    contact: organization && companyKey(name)!==companyKey(organization) ? name : '',
    address: (recipient.addressLines.length ? recipient.addressLines.join('\n') : recipient.address).trim(),
    email: recipient.email.trim(), mobile: recipient.mobile.trim(), taxId: recipient.taxId.trim(),
    referenceCode: recipient.referenceCode.trim(),
  };
}

function ClientBlock({ owner, clients, clientFailure, value: s, change, onClientNotice }: Omit<Props, 'images' | 'editBranding'> & {clients:SavedClient[]}) {
  const {recipient,fields} = s;
  const [showClients,setShowClients] = useState(false);
  const [editingContact,setEditingContact] = useState(false);
  const [query,setQuery] = useState('');
  const [addingContact,setAddingContact] = useState(false);
  const [editingCompany,setEditingCompany] = useState(false);
  const storedName = recipient.clientName.trim() || recipient.name.trim();
  const hasCompany = !!recipient.organization.trim();
  const useOrganization = hasCompany || editingCompany;
  const company = useOrganization ? recipient.organization : recipient.clientName || recipient.name;
  const distinctContact = useOrganization && !!storedName && companyKey(storedName) !== companyKey(company);
  const hasRecipient = !!(company.trim() || billAddresses(s).some(line=>line.trim()));
  const savedClient = clients.find(client=>companyKey(client.name)===companyKey(company));
  const canSave = !!owner && !!company.trim()
    && (!savedClient || JSON.stringify(directoryDetails(savedClient.recipient))!==JSON.stringify(directoryDetails(recipient)));
  const openPicker=()=>{setQuery('');setShowClients(true);};
  function saveToDirectory() {
    if (!owner || !canSave) return;
    try {
      saveClient(owner,{...recipient,clientName:recipient.clientName || recipient.name});
      onClientNotice?.('Client details saved on this device.');
    } catch (error) {
      onClientNotice?.(error instanceof Error ? error.message : 'Client details could not be saved.','error');
    }
  }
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
    <div className="bill-recipient-heading">
      <h3>{advocate(s) ? 'To,' : 'Bill to'}</h3>
      {hasRecipient&&<Menu as="div" className="bill-recipient-menu">
        <MenuButton type="button" className="bill-chip" aria-label="Edit client" title="Edit client">
          <PencilLine size={16} aria-hidden="true" />
        </MenuButton>
        <MenuItems modal={false} anchor="bottom end" className="bill-options-menu">
          {owner&&<MenuItem><button type="button" aria-haspopup="dialog" onClick={openPicker}>
            <UserRoundSearch size={16} aria-hidden="true" />Switch saved client
          </button></MenuItem>}
          <MenuItem><button type="button" aria-haspopup="dialog" onClick={()=>setEditingContact(true)}>
            <Settings2 size={16} aria-hidden="true" />Client details
          </button></MenuItem>
          {(distinctContact || addingContact)
            ? <MenuItem><button type="button" onClick={()=>{update({clientName:'',name:''});setAddingContact(false);}}>
              <UserRoundX size={16} aria-hidden="true" />Clear contact name
            </button></MenuItem>
            : !!company.trim()&&<MenuItem><button type="button" onClick={()=>{
              update({organization:company,clientName:'',name:''});setAddingContact(true);
            }}><UserRoundPlus size={16} aria-hidden="true" />Add contact person</button></MenuItem>}
          {canSave&&<MenuItem><button type="button" onClick={saveToDirectory}>
            <Contact size={16} aria-hidden="true" />Save client
          </button></MenuItem>}
        </MenuItems>
      </Menu>}
    </div>
    <div className="bill-recipient-print" data-has-contact={distinctContact || addingContact}>
    {(distinctContact || addingContact) && <InlineText className="bill-recipient-contact" label="Contact person (optional)" value={recipient.clientName || recipient.name} autoFocus={addingContact&&!distinctContact}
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
    {fields.recipientContact && recipient.email && <p>{recipient.email}</p>}
    {!advocate(s) && fields.taxIds && recipient.taxId && <p>Tax ID: {recipient.taxId}</p>}
    </div>
    {!hasRecipient&&owner&&<button type="button" className="bill-chip bill-choose-client" aria-haspopup="dialog" onClick={openPicker}>
      <UserRoundSearch size={16} aria-hidden="true" />Choose saved client
    </button>}
    {editingContact && <Dialog title="Client details" close={() => setEditingContact(false)} className="bill-inspector">
      <div className="field-grid">{contact('Client email','email')}{contact('Client mobile','mobile')}</div>
    </Dialog>}
    {showClients && <Dialog title="Choose saved client" close={() => setShowClients(false)} className="bill-client-chooser">
      <label>Find a client<input type="search" value={query} onChange={event => setQuery(event.target.value)} autoFocus /></label>
      {clientFailure&&<p className="muted">{clientFailure}</p>}
      <ul className="bill-client-list">
        {matchingClients.map(client => <li key={client.key}>
          <button type="button" onClick={() => {
            change({...s,recipient:{...client.recipient,addressLines:[...client.recipient.addressLines]}});
            setAddingContact(false);
            setShowClients(false);
            onClientNotice?.('Saved client applied.');
          }}>{client.name}</button>
        </li>)}
      </ul>
      {!matchingClients.length &&
        <p className="muted">{clients.length ? 'No matching clients.' : 'No saved clients yet.'}</p>}
    </Dialog>}
  </section>;
}
