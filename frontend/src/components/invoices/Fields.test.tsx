import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { newDraft, lineItemSchema, snapshotSchema } from '../../models/invoice';
import { Fields } from './Fields';

jest.mock('./Workspace', () => ({ templateNames: {} }));

test('advocate forms hide tax inputs while other invoice templates retain them', () => {
  const value = newDraft().snapshot;
  value.lineItems = [lineItemSchema.parse({ id: 'test', taxRate: '18' })];
  const { rerender } = render(<Fields value={value} change={() => {}} catalogue={[]} upload={() => {}} busy={false} tab="content" images={{}} />);
  expect(screen.queryByLabelText('Tax rate %')).toBeNull();
  rerender(<Fields value={{ ...value, template: 'classic-tax' }} change={() => {}} catalogue={[]} upload={() => {}} busy={false} tab="content" images={{}} />);
  expect((screen.getByLabelText('Tax rate %') as HTMLInputElement).value).toBe('18');
});

test('custom columns can be added, filled, renamed and hidden without losing cell values', () => {
  function Form() {
    const [value, change] = useState(snapshotSchema.parse({ lineItems: [{ id: 'test' }] }));
    return <><Fields value={value} change={change} catalogue={[]} upload={() => {}} busy={false} tab="columns" images={{}} />
      <Fields value={value} change={change} catalogue={[]} upload={() => {}} busy={false} tab="content" images={{}} />
      <output data-testid="snapshot">{JSON.stringify(value)}</output></>;
  }
  render(<Form />);
  fireEvent.change(screen.getByLabelText('New column name'), { target: { value: 'Reference' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add column' }));
  fireEvent.change(screen.getByLabelText('Reference', { selector: 'textarea' }), { target: { value: 'CASE-42' } });
  fireEvent.change(screen.getByLabelText('Column name'), { target: { value: 'Matter' } });
  expect((screen.getByLabelText('Matter') as HTMLTextAreaElement).value).toBe('CASE-42');
  fireEvent.click(screen.getByLabelText('Show Matter'));
  const value = snapshotSchema.parse(JSON.parse(screen.getByTestId('snapshot').textContent!));
  expect(value.customColumns?.[0].visible).toBe(false);
  expect(Object.values(value.lineItems[0].customValues!)).toEqual(['CASE-42']);
});

test.each(['Example Contact', ''])('removes client and legacy names while preserving company details (%s)', clientName => {
  function Form() {
    const [value, change] = useState(snapshotSchema.parse({ recipient: { clientName, name: 'Legacy Contact',
      organization: 'Example Company', email: 'office@example.test', addressLines: ['12 Example Road'] } }));
    return <><Fields value={value} change={change} catalogue={[]} upload={() => {}} busy={false} tab="content" images={{}} />
      <output data-testid="snapshot">{JSON.stringify(value)}</output></>;
  }
  render(<Form />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove client name', hidden: true }));
  expect((screen.getByLabelText('Client name') as HTMLInputElement).value).toBe('');
  const recipient = snapshotSchema.parse(JSON.parse(screen.getByTestId('snapshot').textContent!)).recipient;
  expect(recipient).toEqual(expect.objectContaining({ clientName: '', name: '', organization: 'Example Company',
    email: 'office@example.test', addressLines: ['12 Example Road'] }));
  expect((screen.getByRole('button', { name: 'Remove client name', hidden: true }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Client name'), { target: { value: 'New Contact' } });
  const updated = snapshotSchema.parse(JSON.parse(screen.getByTestId('snapshot').textContent!)).recipient;
  expect(updated.clientName).toBe('New Contact');
  expect(updated.name).toBe('New Contact');
});

test('keeps the saved bill kind while moving its control to Design',()=>{
  const value=newDraft().snapshot;
  value.metadata.documentKind='invoice';value.metadata.documentType='invoice';
  const {rerender}=render(<Fields value={value} change={()=>{}} catalogue={[]} upload={()=>{}} busy={false} tab="content" images={{}}/>);
  expect(screen.queryByLabelText('Document type')).toBeNull();
  expect(screen.queryByRole('button',{name:'Add column'})).toBeNull();
  expect(screen.getByRole('button',{name:'Add bill entry'})).toBeTruthy();
  rerender(<Fields value={value} change={()=>{}} catalogue={[]} upload={()=>{}} busy={false} tab="design" images={{}}/>);
  expect((screen.getByLabelText('Bill or invoice') as HTMLSelectElement).value).toBe('invoice');
});

test('renames built-in PDF headings and clears overrides back to template defaults',()=>{
 const before=process.env.REACT_APP_COLUMN_LABELS_ENABLED;process.env.REACT_APP_COLUMN_LABELS_ENABLED='true';
 try{
  function Form(){const[value,change]=useState(newDraft().snapshot);return <><Fields value={value} change={change} catalogue={[]} upload={()=>{}} busy={false} tab="columns" images={{}}/><output data-testid="snapshot">{JSON.stringify(value)}</output></>;}
  render(<Form/>);
  fireEvent.change(screen.getByLabelText('Column heading: Particular'),{target:{value:'Services provided'}});
  expect(snapshotSchema.parse(JSON.parse(screen.getByTestId('snapshot').textContent!)).columnLabels?.particular).toBe('Services provided');
  fireEvent.change(screen.getByLabelText('Column heading: Particular'),{target:{value:''}});
  expect(snapshotSchema.parse(JSON.parse(screen.getByTestId('snapshot').textContent!)).columnLabels).toBeUndefined();
  fireEvent.change(screen.getByLabelText('Column heading: Amount'),{target:{value:'Payable'}});
  fireEvent.click(screen.getByRole('button',{name:'Reset column headings'}));
  expect(snapshotSchema.parse(JSON.parse(screen.getByTestId('snapshot').textContent!)).columnLabels).toBeUndefined();
 }finally{if(before===undefined)delete process.env.REACT_APP_COLUMN_LABELS_ENABLED;else process.env.REACT_APP_COLUMN_LABELS_ENABLED=before;}
});

 test('an empty bill shows an initial entry, commits edits, and keeps a form after the last removal',()=>{
 const initial=snapshotSchema.parse({});const changes=jest.fn();
 function Form(){const [value,setValue]=useState(initial);return <><Fields value={value} change={next=>{changes(next);setValue(next);}} catalogue={[]} upload={()=>{}} busy={false} tab="content" images={{}}/><output data-testid="entry-state">{JSON.stringify(value.lineItems)}</output></>;}
 render(<Form/>);expect(screen.getByLabelText('Particular')).toBeTruthy();expect(changes).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText('Particular'),{target:{value:'Professional services'}});
 fireEvent.change(screen.getByLabelText('Amount override'),{target:{value:'1200'}});
 expect(JSON.parse(screen.getByTestId('entry-state').textContent!)).toEqual([expect.objectContaining({particular:'Professional services',amount:'1200'})]);
 fireEvent.click(screen.getByRole('button',{name:'Add bill entry'}));expect(screen.getAllByLabelText('Particular')).toHaveLength(2);
 fireEvent.click(screen.getAllByRole('button',{name:'Remove entry'})[1]);
 expect((screen.getByLabelText('Particular') as HTMLTextAreaElement).value).toBe('Professional services');
 fireEvent.click(screen.getByRole('button',{name:'Remove entry'}));expect(screen.getByLabelText('Particular')).toBeTruthy();
 expect((screen.getByRole('button',{name:'Remove entry'}) as HTMLButtonElement).disabled).toBe(true);
 });
