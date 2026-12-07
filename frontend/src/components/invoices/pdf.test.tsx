import { render } from '@testing-library/react';
import { newDraft, templateIds } from '../../models/invoice';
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
  expect(container.textContent).toContain(snapshot.issuer.bankDetails);
});

test('stamp appears only after its visibility is enabled', () => {
  const snapshot = newDraft().snapshot;
  snapshot.issuer.stampLines = ['Example Official Stamp'];
  const { container, rerender } = render(<InvoicePdf snapshot={snapshot} images={{}} />);
  expect(container.textContent).not.toContain('Example Official Stamp');
  rerender(<InvoicePdf snapshot={{ ...snapshot, fields: { ...snapshot.fields, stamp: true } }} images={{}} />);
  expect(container.textContent).toContain('Example Official Stamp');
});
