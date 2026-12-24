import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { SavedClient } from './clientDirectory';
import { useState } from 'react';
import { lineItemSchema, newDraft, snapshotSchema, templateIds, type Snapshot } from '../../models/invoice';
import { DocumentCanvas } from './DocumentCanvas';
import { BillDetails, BillNumberField } from './BillDetails';
import { Checks } from './Checks';
import { Fields } from './Fields';

jest.mock('./Workspace', () => ({ templateNames: {} }));

beforeAll(() => {
  if (typeof ResizeObserver === 'undefined') {
    global.ResizeObserver = class {
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
    };
  }
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

const controls = {catalogue:[],upload:jest.fn(),busy:false,images:{}};
function Page({ initial = newDraft().snapshot, changed, options, design, checks, editBranding = jest.fn(), clients }: {
  initial?: Snapshot; changed?: (s:Snapshot) => void; options?: boolean; design?: boolean; checks?: boolean; editBranding?: jest.Mock; clients?: SavedClient[];
}) {
  const [value,setValue] = useState(initial);
  function change(next:Snapshot) { changed?.(next); setValue(next); }
  return <>
    {options && <Fields {...controls} value={value} change={change} tab="options" />}
    {design && <Fields {...controls} value={value} change={change} tab="design" />}
    <BillNumberField value={value} change={change} busy={false} />
    <BillDetails value={value} change={change} busy={false} compact={false} />
    <DocumentCanvas owner={clients ? "synthetic-owner" : undefined} clients={clients} images={{}} value={value} change={change} editBranding={editBranding} />
    {checks && <Checks snapshot={value} blankPages={[]} />}
    <output data-testid="snapshot">{JSON.stringify(value)}</output>
  </>;
}
const snapshot = () => snapshotSchema.parse(JSON.parse(screen.getByTestId('snapshot').textContent!));

test('uses each template and opens branding from its image position',() => {
  const editBranding = jest.fn();
  for(const template of templateIds){
    const view = render(<Page initial={newDraft(template).snapshot} editBranding={editBranding} />);
    expect(screen.getByRole('article').dataset.template).toBe(template);
    expect(screen.getByRole('table',{name:'Bill entries'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:/^(Add|Edit|Show) logo$/}));
    expect(editBranding).toHaveBeenLastCalledWith('logo');
    view.unmount();
  }
});

test('keeps advocate tax controls hidden and shows invoice tax in the table',() => {
  const value = newDraft().snapshot;
  value.lineItems = [lineItemSchema.parse({id:'test',taxRate:'18'})];
  const {rerender} = render(<Page key="bill" initial={value} />);
  expect(screen.queryByLabelText('Tax rate %')).toBeNull();
  rerender(<Page key="invoice" initial={{...value,template:'classic-tax'}} />);
  expect((screen.getByLabelText('Tax rate %') as HTMLTextAreaElement).value).toBe('18');
});

test('adds a column at the table and keeps values when renamed or hidden',() => {
  render(<Page initial={snapshotSchema.parse({lineItems:[{id:'test'}]})} />);
  fireEvent.click(screen.getByRole('button',{name:'Add column'}));
  fireEvent.change(screen.getByLabelText('Column name'),{target:{value:'Matter'}});
  fireEvent.click(screen.getByRole('button',{name:'Add'}));
  fireEvent.change(screen.getByLabelText('Matter'),{target:{value:'CASE-42'}});
  fireEvent.change(screen.getByLabelText('Column heading: Matter'),{target:{value:'Court reference'}});
  expect((screen.getByLabelText('Court reference') as HTMLTextAreaElement).value).toBe('CASE-42');
  fireEvent.click(screen.getByRole('button',{name:'Manage columns'}));
  fireEvent.click(screen.getByLabelText('Show Court reference'));
  expect(snapshot().customColumns?.[0].visible).toBe(false);
  expect(Object.values(snapshot().lineItems[0].customValues!)).toEqual(['CASE-42']);
});

test.each(['Example Contact',''])('clears the contact name while keeping company details (%s)',clientName => {
  render(<Page initial={snapshotSchema.parse({recipient:{clientName,name:'Legacy Contact',
    organization:'Example Company',email:'office@example.test',addressLines:['12 Example Road']}})} />);
  fireEvent.click(screen.getByRole('button',{name:'Edit client'}));
  fireEvent.click(screen.getByRole('menuitem',{name:'Clear contact name'}));
  expect(screen.queryByLabelText('Contact person (optional)')).toBeNull();
  expect((screen.getByLabelText('Client or company name') as HTMLTextAreaElement).value).toBe('Example Company');
  expect(snapshot().recipient).toMatchObject({clientName:'',name:'',organization:'Example Company',
    email:'office@example.test',addressLines:['12 Example Road']});
  fireEvent.click(screen.getByRole('button',{name:'Edit client'}));
  fireEvent.click(screen.getByRole('menuitem',{name:'Add contact person'}));
  fireEvent.change(screen.getByLabelText('Contact person (optional)'),{target:{value:'New Contact'}});
  expect(snapshot().recipient).toMatchObject({clientName:'New Contact',name:'New Contact'});
});

test('keeps bill kind in Design and updates the document heading',() => {
  render(<Page design />);
  fireEvent.change(screen.getByLabelText('Bill or invoice'),{target:{value:'invoice'}});
  expect(snapshot().metadata).toMatchObject({documentKind:'invoice',documentType:'invoice'});
  expect(screen.getByRole('article',{name:'Invoice'})).toBeTruthy();
  expect(screen.queryByRole('heading',{name:'Invoice'})).toBeNull();
});

test('renames headings on the document when enabled and clears them to template defaults',() => {
  const previous = process.env.REACT_APP_COLUMN_LABELS_ENABLED;
  process.env.REACT_APP_COLUMN_LABELS_ENABLED = 'true';
  try {
    render(<Page />);
    const heading = screen.getByLabelText('Column heading: Particular') as HTMLTextAreaElement;
    act(() => heading.focus());
    expect(heading.value).toBe('Particular');
    fireEvent.change(heading,{target:{value:'Services provided'}});
    expect(snapshot().columnLabels?.particular).toBe('Services provided');
    fireEvent.change(heading,{target:{value:''}});
    expect(snapshot().columnLabels).toBeUndefined();
    expect(heading.getAttribute('placeholder')).toBe('Particular');
    expect(heading.value).toBe('');
    act(() => heading.blur());
    expect(heading.value).toBe('Particular');
    fireEvent.change(heading,{target:{value:'Expense'}});
    fireEvent.click(screen.getByRole('button',{name:'Manage columns'}));
    fireEvent.click(screen.getByRole('button',{name:'Reset column headings'}));
    expect(snapshot().columnLabels).toBeUndefined();
  } finally {
    if(previous === undefined) delete process.env.REACT_APP_COLUMN_LABELS_ENABLED;
    else process.env.REACT_APP_COLUMN_LABELS_ENABLED = previous;
  }
});

test('keeps an unsaved initial entry, edits exact money, navigates cells and restores the placeholder row after removal',() => {
  const changed = jest.fn();
  render(<Page changed={changed} />);
  expect(screen.getByLabelText('Particular')).toBeTruthy();
  expect(changed).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Particular'),{target:{value:'Professional services'}});
  fireEvent.change(screen.getByLabelText('Amount override'),{target:{value:'1200.10'}});
  expect(screen.getByLabelText('Document total').textContent).toBe('1200.10');
  fireEvent.click(screen.getByRole('button',{name:'Add row'}));
  const particulars = screen.getAllByLabelText('Particular');
  expect(particulars).toHaveLength(2);
  act(() => particulars[0].focus());
  fireEvent.keyDown(particulars[0],{key:'Enter'});
  expect(document.activeElement).toBe(particulars[1]);
  fireEvent.click(screen.getByRole('button',{name:'Remove row 2'}));
  expect(snapshot().lineItems).toEqual([expect.objectContaining({particular:'Professional services',amount:'1200.10'})]);
  fireEvent.click(screen.getByRole('button',{name:'Remove row 1'}));
  expect(snapshot().lineItems).toEqual([]);
  expect(screen.getByLabelText('Particular')).toBeTruthy();
});

test('keeps total controls beside the footer and updates the exact bill total, wording and Checks', () => {
  const initial = snapshotSchema.parse({fields:{amountInWords:true},lineItems:[{id:'one',amount:'100000.05',particular:'Services'}]});
  render(<Page initial={initial} checks />);
  const totals = within(screen.getByRole('region',{name:'Bill total'}));
  const table = within(screen.getByRole('table',{name:'Bill entries'}));
  const override = totals.getByRole('textbox',{name:'Total override'});
  const words = totals.getByRole('textbox',{name:'Amount in words'}) as HTMLTextAreaElement;
  const fill = totals.getByRole('button',{name:'Fill amount in words'});

  expect(screen.getByRole('button',{name:'Manage columns'}).closest('.bill-entry-toolbar')?.nextElementSibling)
    .toBe(screen.getByRole('region',{name:'Bill total'}));
  expect(table.getByLabelText('Document total').textContent).toBe('100000.05');
  expect(words.placeholder).toBe('One Lakh and Five Paise Only');
  expect(words.value).toBe('');

  fireEvent.change(override,{target:{value:'0.00'}});
  expect(table.getByLabelText('Document total').textContent).toBe('0.00');
  expect(totals.getByText('Override active')).toBeTruthy();
  expect(screen.getByText('The total override differs from the calculated total.')).toBeTruthy();
  expect(screen.getByText('Bill total',{selector:'dt'}).nextElementSibling?.textContent).toBe('0.00');

  fireEvent.change(words,{target:{value:'Custom receipt wording'}});
  expect(table.getByText('Total ( Custom receipt wording )')).toBeTruthy();
  fireEvent.click(fill);
  expect(snapshot()).toMatchObject({total:'0.00',amountInWords:'Zero Only',metadata:{amountInWords:'Zero Only'}});
  expect(table.getByText('Total ( Zero Only )')).toBeTruthy();

  fireEvent.click(totals.getByRole('button',{name:'Clear override'}));
  expect(document.activeElement).toBe(override);
  expect(snapshot().total).toBeNull();
  expect(table.getByLabelText('Document total').textContent).toBe('100000.05');
  expect(screen.queryByText('The total override differs from the calculated total.')).toBeNull();
  fireEvent.change(words,{target:{value:''}});
  expect(table.getByText('Total ( One Lakh and Five Paise Only )')).toBeTruthy();
});

test('retains saved wording when hidden and keeps auto-fill disabled until a valid total exists', () => {
  const initial = snapshotSchema.parse({amountInWords:'Legacy receipt wording',fields:{amountInWords:false}});
  const {rerender} = render(<Page key="hidden" initial={initial} />);
  const totals = within(screen.getByRole('region',{name:'Bill total'}));
  expect(totals.getByRole('textbox',{name:'Total override'})).toBeTruthy();
  expect(totals.queryByRole('textbox',{name:'Amount in words'})).toBeNull();
  expect(totals.queryByRole('button',{name:'Fill amount in words'})).toBeNull();
  expect(snapshot().amountInWords).toBe('Legacy receipt wording');

  rerender(<Page key="shown" initial={{...initial,fields:{...initial.fields,amountInWords:true}}} />);
  const shown = within(screen.getByRole('region',{name:'Bill total'}));
  expect((shown.getByRole('textbox',{name:'Amount in words'}) as HTMLTextAreaElement).value).toBe('Legacy receipt wording');
  expect((shown.getByRole('button',{name:'Fill amount in words'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(shown.getByRole('textbox',{name:'Total override'}),{target:{value:'1.001'}});
  expect(shown.getByText('Enter a valid amount')).toBeTruthy();
  expect((shown.getByRole('button',{name:'Fill amount in words'}) as HTMLButtonElement).disabled).toBe(true);
});

test('keeps line breaks in the recipient address while editing',() => {
  render(<Page />);
  const address = screen.getByLabelText('Recipient address');
  fireEvent.change(address,{target:{value:'8 Example Road\n'}});
  expect((address as HTMLTextAreaElement).value).toBe('8 Example Road\n');
  fireEvent.change(address,{target:{value:'8 Example Road\nExample District'}});
  expect(snapshot().recipient.addressLines).toEqual(['8 Example Road','Example District']);
});

test('shows the saved company once, skips removed fields and preserves old record data', () => {
  const company = 'Example Manufacturing and Educational Supplies Private Limited';
  const initial = snapshotSchema.parse({
    issuer:{taxId:'OFFICE-01'},recipient:{organization:company,clientName:'example manufacturing and educational supplies private limited',
      taxId:'CLIENT-01',referenceCode:'LEGACY-DETAIL'},metadata:{currency:'INR'},
    fields:{notes:false,terms:false,amountInWords:false},
  });
  render(<Page initial={initial} clients={[{key:'example',name:company,recipient:initial.recipient,updatedAt:'2026-12-24'}]} />);
  expect((screen.getByLabelText('Client or company name') as HTMLTextAreaElement).value).toBe(company);
  expect(screen.queryByLabelText('Contact person (optional)')).toBeNull();
  for(const label of ['Issuer tax ID','Client tax ID','Reference code','Currency code','Notes','Terms','Amount in words'])
    expect(screen.queryByLabelText(label)).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Edit client'}));
  expect(screen.queryByRole('menuitem',{name:'Save client'})).toBeNull();
  fireEvent.click(screen.getByRole('menuitem',{name:'Switch saved client'}));
  expect(screen.getByRole('dialog',{name:'Choose saved client'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:company}));
  expect(screen.queryByRole('dialog',{name:'Choose saved client'})).toBeNull();
  fireEvent.change(screen.getByLabelText('Client or company name'),{target:{value:'Renamed Company'}});
  expect(screen.queryByLabelText('Contact person (optional)')).toBeNull();
  expect(snapshot()).toMatchObject({issuer:{taxId:'OFFICE-01'},recipient:{taxId:'CLIENT-01',referenceCode:'LEGACY-DETAIL',
    organization:'Renamed Company'},metadata:{currency:'INR'}});
});

test('shows row movement and removal directly and puts the page break under More',() => {
  render(<Page initial={snapshotSchema.parse({lineItems:[{id:'test',particular:'First'},{id:'second',particular:'Second'}]})} />);
  fireEvent.click(screen.getByRole('button',{name:'Move row 2 up'}));
  expect(snapshot().lineItems.map(row => row.id)).toEqual(['second','test']);
  expect(screen.queryByLabelText('Start on a new page')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'More for row 1'}));
  fireEvent.click(screen.getByLabelText('Start on a new page'));
  expect(snapshot().lineItems[0].pageBreakBefore).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Done'}));
  expect(screen.queryByRole('dialog',{name:'More for row 1'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Remove row 1'}));
  expect(snapshot().lineItems.map(row => row.id)).toEqual(['test']);
});

test('replacing a company name does not replace the distinct contact while the field is empty', () => {
  render(<Page initial={snapshotSchema.parse({recipient:{organization:'Original Company',clientName:'Contact Person'}})} />);
  const field = screen.getByLabelText('Client or company name');
  fireEvent.focus(field);
  fireEvent.change(field,{target:{value:''}});
  fireEvent.change(field,{target:{value:'New Company'}});
  fireEvent.blur(field);
  expect(snapshot().recipient).toMatchObject({organization:'New Company',clientName:'Contact Person'});
});

test('keeps all tracking fields and Other details in the compact disclosure', () => {
  function CompactHeader() {
    const [value,setValue] = useState(() => newDraft().snapshot);
    return <BillDetails value={value} change={setValue} busy={false} compact />;
  }
  render(<CompactHeader />);
  const toggle = screen.getByRole('button',{name:'Bill details'});
  const details = within(screen.getByRole('region',{name:'Bill details'}));
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(details.queryByRole('textbox',{name:'Document number'})).toBeNull();
  expect(details.queryByRole('button',{name:'Other details'})).toBeNull();
  fireEvent.click(toggle);
  fireEvent.change(details.getByLabelText('Document number'),{target:{value:'MOBILE-42'}});
  fireEvent.change(details.getByLabelText('Issue date'),{target:{value:'2026-12-10'}});
  expect(details.getByLabelText('Due date').getAttribute('min')).toBe('2026-12-10');
  expect(details.getByLabelText('Reference')).toBeTruthy();
  fireEvent.click(details.getByRole('button',{name:'Other details'}));
  const dialog = screen.getByRole('dialog',{name:'Other bill details'});
  fireEvent.click(within(dialog).getByRole('button',{name:'Close dialog'}));
  fireEvent.click(toggle);
  expect(details.queryByRole('textbox',{name:'Document number'})).toBeNull();
  fireEvent.click(toggle);
  expect((details.getByLabelText('Document number') as HTMLInputElement).value).toBe('MOBILE-42');
});

test('keeps advocate tracking fields outside the printed face and matches the PDF table totals', () => {
  const {container} = render(<Page initial={snapshotSchema.parse({
    issuer:{designation:'Advocate'},metadata:{issueDate:'2026-12-09',invoiceNumber:'OFFICE-2'},
    lineItems:[{id:'test',amount:'48200'}],
  })} />);
  const paper = screen.getByRole('article');
  expect(paper.contains(screen.getByLabelText('Document number'))).toBe(false);
  expect(paper.contains(screen.getByLabelText('Issue date'))).toBe(false);
  expect((screen.getByLabelText('Cover note') as HTMLTextAreaElement).value).toContain('09 Dec 2026');
  expect((screen.getByLabelText('Designation') as HTMLTextAreaElement).value).toBe('(Advocate)');
  expect(screen.queryByRole('columnheader',{name:'Actions'})).toBeNull();
  expect([...container.querySelectorAll('col')].map(col => col.style.width)).toEqual(['8%','30%','47%','15%']);
  expect(container.querySelector('tfoot')?.textContent).toContain('48200.00');
  expect((screen.getByLabelText('Amount override') as HTMLTextAreaElement).value).toBe('48200.00');
  fireEvent.focus(screen.getByLabelText('Amount override'));
  expect((screen.getByLabelText('Amount override') as HTMLTextAreaElement).value).toBe('48200.00');
});

test('hides the stamp text editor when disabled or when a stamp image is selected', () => {
  const {rerender} = render(<Page key="hidden" />);
  expect(screen.queryByLabelText('Stamp text')).toBeNull();
  expect(screen.queryByRole('button',{name:'Show stamp'})).toBeNull();
  rerender(<Page key="text" initial={snapshotSchema.parse({fields:{stamp:true},issuer:{name:'Example Advocate'}})} />);
  expect((screen.getByLabelText('Stamp text') as HTMLTextAreaElement).value).toContain('Example Advocate');
  rerender(<Page key="image" initial={snapshotSchema.parse({fields:{stamp:true},stampAssetId:'stamp-1'})} />);
  expect(screen.queryByLabelText('Stamp text')).toBeNull();
});

test('keeps generated text on focus and saves a directly edited cover note',() => {
  render(<Page initial={snapshotSchema.parse({issuer:{name:'Test Advocate',designation:'Advocate'},
    metadata:{issueDate:'2026-12-24',sectionHeading:''},fields:{stamp:true},lineItems:[{id:'test',quantity:'2',unitPrice:'10'}]})} />);
  for(const [label,value] of [['Cover note','Please find enclosed the expense bill, dated 24 Dec 2026.'],
    ['Designation','(Advocate)'],['Section heading','Expenses'],['Serial label','1'],['Amount override','20.00'],
    ['Stamp text','Test Advocate\nAdvocate']]){
    const field = screen.getByLabelText(label) as HTMLTextAreaElement;
    act(() => field.focus());
    expect(field.value).toBe(value);
  }
  const cover = screen.getByLabelText('Cover note');
  act(() => cover.focus());
  fireEvent.change(cover,{target:{value:'Please find enclosed the updated expense bill, dated 24 Dec 2026.'}});
  expect(snapshot().metadata.coverNote).toContain('updated expense bill');
});

test('requires confirmation to delete a populated column and protects the last visible column',() => {
  render(<Page initial={snapshotSchema.parse({
    columns:{serialNumber:true,partyName:false,particular:false,amount:false},
    customColumns:[{id:'file',label:'File no.'}],lineItems:[{id:'test',customValues:{file:'A-42'}}],
  })} />);
  fireEvent.click(screen.getByRole('button',{name:'Manage columns'}));
  fireEvent.click(screen.getByRole('button',{name:'Delete column File no.'}));
  expect(screen.getByRole('alertdialog',{name:'Delete column?'})).toBeTruthy();
  expect(snapshot().lineItems[0].customValues?.file).toBe('A-42');
  fireEvent.click(screen.getByRole('button',{name:'Delete column'}));
  expect(snapshot().customColumns).toEqual([]);
  expect(snapshot().lineItems[0].customValues?.file).toBeUndefined();
  expect((screen.getByLabelText('Show S.No') as HTMLInputElement).disabled).toBe(true);
});

test('adds optional sections on demand and retains hidden notes and terms',() => {
  render(<Page />);
  for(const label of ['Notes','Terms','Bank details']){
    expect(screen.queryByLabelText(label,{exact:true})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Add ' + label}));
    fireEvent.change(screen.getByLabelText(label,{exact:true}),{target:{value:label + ' example'}});
  }
  fireEvent.click(screen.getByRole('button',{name:'Hide Notes'}));
  expect(screen.queryByLabelText('Notes',{exact:true})).toBeNull();
  expect(snapshot().metadata.notes).toBe('Notes example');
  fireEvent.click(screen.getByRole('button',{name:'Add Notes'}));
  expect((screen.getByLabelText('Notes',{exact:true}) as HTMLTextAreaElement).value).toBe('Notes example');
  fireEvent.click(screen.getByRole('button',{name:'Remove Bank details'}));
  expect(snapshot().issuer.bankDetails).toBe('Bank details example');
  fireEvent.click(screen.getByRole('button',{name:'Remove bank details'}));
  expect(screen.queryByLabelText('Bank details',{exact:true})).toBeNull();
  expect(snapshot().issuer.bankDetails).toBe('');
});

test('keeps Page options focused on document visibility',() => {
  render(<Page options />);
  fireEvent.click(screen.getByLabelText('Due date',{selector:'input[type=checkbox]'}));
  expect(snapshot().fields.dueDate).toBe(false);
  expect(screen.queryByLabelText('Due date',{selector:'input[type=date]'})).toBeNull();
});

test('keeps a new amount in its typed form until focus leaves the cell', () => {
  render(<Page />);
  const amount = screen.getByLabelText('Amount override') as HTMLTextAreaElement;
  act(() => amount.focus());
  fireEvent.change(amount,{target:{value:'7'}});
  expect(amount.value).toBe('7');
  fireEvent.change(amount,{target:{value:'75'}});
  act(() => amount.blur());
  expect(amount.value).toBe('75.00');
});

test('labels the bill number field with the active client name or a generic fallback', () => {
  const empty = newDraft().snapshot;
  const { rerender } = render(<BillNumberField value={empty} change={() => {}} busy={false} />);
  expect(screen.getByText('Bill number')).toBeTruthy();

  const withCompany = snapshotSchema.parse({ recipient: { organization: 'Vidya Prakashan Mandir (P) Ltd.' } });
  rerender(<BillNumberField value={withCompany} change={() => {}} busy={false} />);
  expect(screen.getByText('Bill number of this client - Vidya Prakashan Mandir (P) Ltd.')).toBeTruthy();

  const withContact = snapshotSchema.parse({ recipient: { clientName: 'Example Contact' } });
  rerender(<BillNumberField value={withContact} change={() => {}} busy={false} />);
  expect(screen.getByText('Bill number of this client - Example Contact')).toBeTruthy();
});
