import { act, fireEvent, render, screen } from '@testing-library/react';
import type { SavedClient } from './clientDirectory';
import { useState } from 'react';
import { lineItemSchema, newDraft, snapshotSchema, templateIds, type Snapshot } from '../../models/invoice';
import { DocumentCanvas } from './DocumentCanvas';
import { Fields } from './Fields';

jest.mock('./Workspace', () => ({ templateNames: {} }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

const controls = {catalogue:[],upload:jest.fn(),busy:false,images:{}};
function Page({ initial = newDraft().snapshot, changed, columns, design, editBranding = jest.fn(), clients }: {
  initial?: Snapshot; changed?: (s:Snapshot) => void; columns?: boolean; design?: boolean; editBranding?: jest.Mock; clients?: SavedClient[];
}) {
  const [value,setValue] = useState(initial);
  function change(next:Snapshot) { changed?.(next); setValue(next); }
  return <>
    {columns && <Fields {...controls} value={value} change={change} tab="columns" />}
    {design && <Fields {...controls} value={value} change={change} tab="design" />}
    <DocumentCanvas owner={clients ? "synthetic-owner" : undefined} clients={clients} images={{}} value={value} change={change} editBranding={editBranding} />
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

test('keeps custom cell values when their column is renamed or hidden',() => {
  render(<Page columns initial={snapshotSchema.parse({lineItems:[{id:'test'}]})} />);
  fireEvent.change(screen.getByLabelText('New column name'),{target:{value:'Matter'}});
  fireEvent.click(screen.getByRole('button',{name:'Add column'}));
  fireEvent.change(screen.getByLabelText('Matter'),{target:{value:'CASE-42'}});
  fireEvent.change(screen.getByLabelText('Column name'),{target:{value:'Reference code for court'}});
  expect((screen.getByLabelText('Reference code for court') as HTMLTextAreaElement).value).toBe('CASE-42');
  fireEvent.click(screen.getByLabelText('Show Reference code for court'));
  expect(snapshot().customColumns?.[0].visible).toBe(false);
  expect(Object.values(snapshot().lineItems[0].customValues!)).toEqual(['CASE-42']);
});

test.each(['Example Contact',''])('clears the contact name while keeping company details (%s)',clientName => {
  render(<Page initial={snapshotSchema.parse({recipient:{clientName,name:'Legacy Contact',
    organization:'Example Company',email:'office@example.test',addressLines:['12 Example Road']}})} />);
  fireEvent.click(screen.getByRole('button',{name:'Clear contact name'}));
  expect(screen.queryByLabelText('Contact person (optional)')).toBeNull();
  expect((screen.getByLabelText('Client or company name') as HTMLTextAreaElement).value).toBe('Example Company');
  expect(snapshot().recipient).toMatchObject({clientName:'',name:'',organization:'Example Company',
    email:'office@example.test',addressLines:['12 Example Road']});
  fireEvent.click(screen.getByRole('button',{name:'Add contact person'}));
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
    render(<Page columns />);
    const heading = screen.getAllByLabelText('Column heading: Particular').find(node => node.tagName === 'TEXTAREA')!;
    fireEvent.change(heading,{target:{value:'Services provided'}});
    expect(snapshot().columnLabels?.particular).toBe('Services provided');
    fireEvent.change(heading,{target:{value:''}});
    expect(snapshot().columnLabels).toBeUndefined();
    expect(heading.getAttribute('placeholder')).toBe('Particular');
    fireEvent.change(heading,{target:{value:'Expense'}});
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
  fireEvent.click(screen.getByRole('button',{name:'Choose saved client'}));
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
  expect((screen.getByLabelText('Amount override') as HTMLTextAreaElement).value).toBe('48200');
});

test('hides the stamp text editor when disabled or when a stamp image is selected', () => {
  const {rerender} = render(<Page key="hidden" />);
  expect(screen.queryByLabelText('Stamp text')).toBeNull();
  rerender(<Page key="text" initial={snapshotSchema.parse({fields:{stamp:true},issuer:{name:'Example Advocate'}})} />);
  expect((screen.getByLabelText('Stamp text') as HTMLTextAreaElement).value).toContain('Example Advocate');
  rerender(<Page key="image" initial={snapshotSchema.parse({fields:{stamp:true},stampAssetId:'stamp-1'})} />);
  expect(screen.queryByLabelText('Stamp text')).toBeNull();
});
