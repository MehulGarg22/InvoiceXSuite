import { render } from '@testing-library/react';
import { newDraft, snapshotSchema, templateIds } from '../../models/invoice';
import { InvoicePdf } from './pdf';

jest.mock('./fonts', () => ({}));
jest.mock('@react-pdf/renderer', () => {
  const React = require('react');
  const Container = ({ children }: { children?: React.ReactNode }) => React.createElement('div', null, children);
  return { Document: Container, Page: Container, Text: Container, View: Container, Link: Container, Image: () => null, pdf: jest.fn() };
});

test.each(templateIds)('renders entered bank details for %s', template => {
  const snapshot = newDraft(template).snapshot;
  snapshot.issuer.bankDetails = 'Example Bank Account 123456\nIFSC EXAMPLE001';
  const { container } = render(<InvoicePdf snapshot={snapshot} images={{}} />);
  expect(container.textContent).toContain('Bank Details:' + snapshot.issuer.bankDetails);
});

test('stamp appears only after its visibility is enabled', () => {
  const snapshot = newDraft().snapshot;
  snapshot.issuer.stampLines = ['Example Official Stamp'];
  const { container, rerender } = render(<InvoicePdf snapshot={snapshot} images={{}} />);
  expect(container.textContent).not.toContain('Example Official Stamp');
  rerender(<InvoicePdf snapshot={{ ...snapshot, fields: { ...snapshot.fields, stamp: true } }} images={{}} />);
  expect(container.textContent).toContain('Example Official Stamp');
});

describe.each(templateIds)('%s recipient identity', template => {
  test.each([
    ['Example University Press', 'Example University Press'],
    ['  Example University Press  ', 'example   university press'],
    ['', 'Example University Press'],
  ])('shows company only once for client %s and organization %s', (clientName, organization) => {
    const snapshot = newDraft(template).snapshot;
    snapshot.recipient = { ...snapshot.recipient, clientName, organization };
    const { container } = render(<InvoicePdf snapshot={snapshot} images={{}} />);
    expect(container.textContent?.match(/example\s+university\s+press/gi)).toHaveLength(1);
    expect(container.textContent).not.toContain('Recipient Name');
    expect(snapshot.recipient).toEqual(expect.objectContaining({ clientName, organization }));
  });

  test('keeps a distinct contact and company with address and email', () => {
    const snapshot = newDraft(template).snapshot;
    snapshot.recipient = { ...snapshot.recipient, clientName: 'Example Contact', organization: 'Example University Press',
      addressLines: ['12 Example Road'], email: 'contact@example.test' };
    const { container } = render(<InvoicePdf snapshot={snapshot} images={{}} />);
    for (const text of ['Example Contact', 'Example University Press', '12 Example Road', 'contact@example.test']) {
      expect(container.textContent).toContain(text);
    }
  });

  test('preserves the legacy recipient name fallback', () => {
    const snapshot = newDraft(template).snapshot;
    snapshot.recipient = { ...snapshot.recipient, name: 'Example University Press', organization: 'Example University Press' };
    const { container } = render(<InvoicePdf snapshot={snapshot} images={{}} />);
    expect(container.textContent?.match(/Example University Press/g)).toHaveLength(1);
  });
});

test.each(templateIds)('renders custom built-in headings in %s and restores defaults when cleared',template=>{
 const snapshot=newDraft(template).snapshot;snapshot.columnLabels={particular:'Services provided',amount:'Payable'};
 const {container,rerender}=render(<InvoicePdf snapshot={snapshot} images={{}}/>);
 expect(container.textContent).toContain('Services provided');expect(container.textContent).toContain('Payable');
 rerender(<InvoicePdf snapshot={{...snapshot,columnLabels:{amount:'  '}}} images={{}}/>);expect(container.textContent).toContain('Amount');expect(container.textContent).not.toContain('Payable');
});

test('prints readable cover dates and labels terms without adding a notes heading', () => {
  const snapshot = newDraft().snapshot;
  snapshot.metadata.issueDate = '2026-12-09';
  snapshot.metadata.notes = 'Example note';
  snapshot.metadata.terms = 'Payment on receipt';
  const {container,rerender} = render(<InvoicePdf snapshot={snapshot} images={{}} />);
  expect(container.textContent).toContain('dated 09 Dec 2026.');
  expect(container.textContent).toContain('Example noteTerms:Payment on receipt');
  expect(container.textContent).not.toContain('Notes:');
  expect(container.textContent).not.toContain('Bank Details:');
  rerender(<InvoicePdf snapshot={{...snapshot,fields:{...snapshot.fields,terms:false}}} images={{}} />);
  expect(container.textContent).not.toContain('Terms:');
});

test('does not print headings for empty optional sections while retaining populated headings', () => {
  const snapshot = newDraft().snapshot;
  snapshot.metadata.terms = '  ';
  snapshot.issuer.bankDetails = '\n ';
  const {container,rerender} = render(<InvoicePdf snapshot={snapshot} images={{}} />);
  expect(container.textContent).not.toContain('Terms:');
  expect(container.textContent).not.toContain('Bank Details:');
  rerender(<InvoicePdf snapshot={{...snapshot,metadata:{...snapshot.metadata,terms:'Test terms'},
    issuer:{...snapshot.issuer,bankDetails:'Test account'}}} images={{}} />);
  expect(container.textContent).toContain('Terms:Test terms');
  expect(container.textContent).toContain('Bank Details:Test account');
});

test.each(templateIds)('uses edited layout order in the %s PDF', template => {
  const snapshot = newDraft(template).snapshot;
  snapshot.metadata.coverNote = 'Test position cover';
  snapshot.metadata.sectionHeading = 'Test position heading';
  snapshot.metadata.notes = 'Test position note';
  snapshot.issuer.signOffText = 'Test position closing';
  snapshot.design.blockLayouts = {[template]:{
    align:{closing:'right',cover:'center'},
    order:{header:['section','cover'],footer:['closing','notes']},
  }};
  const {container} = render(<InvoicePdf snapshot={snapshot} images={{}} />);
  const content=container.textContent ?? '';
  expect(content).toMatch(/Test position headingTest position cover/);
  expect(content.indexOf('Test position closing')).toBeLessThan(content.indexOf('Test position note'));
});

test('prints the effective override and wording without the editor controls', () => {
  const snapshot = snapshotSchema.parse({
    lineItems:[{id:'one',particular:'Services',amount:'100000.05'}],
    fields:{amountInWords:true},
    total:'0.00',
    amountInWords:'Legacy receipt wording',
    metadata:{amountInWords:'Approved receipt wording'},
  });
  const {container,rerender} = render(<InvoicePdf snapshot={snapshot} images={{}} />);
  expect(container.textContent).toContain('Total ( Approved receipt wording )0.00');
  for (const text of ['Total override','Clear override','Fill amount in words','Legacy receipt wording'])
    expect(container.textContent).not.toContain(text);

  rerender(<InvoicePdf snapshot={{...snapshot,total:null,amountInWords:'',metadata:{...snapshot.metadata,amountInWords:''}}} images={{}} />);
  expect(container.textContent).toContain('Total ( One Lakh and Five Paise Only )100000.05');

  rerender(<InvoicePdf snapshot={{...snapshot,fields:{...snapshot.fields,amountInWords:false}}} images={{}} />);
  expect(container.textContent).toContain('Total0.00');
  expect(container.textContent).not.toContain('Approved receipt wording');
});
