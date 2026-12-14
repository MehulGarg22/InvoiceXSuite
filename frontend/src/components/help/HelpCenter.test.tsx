import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { HelpCenter } from './HelpCenter';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
beforeEach(() => localStorage.clear());

function mount(path = '/dashboard', openOnMount = true) {
  function Fixture() {
    const [open, setOpen] = useState(openOnMount);
    const { pathname } = useLocation();
    return <>
      <main className="page" id="main" tabIndex={-1}><p>{pathname}</p></main>
      <button onClick={() => setOpen(true)}>Help &amp; walkthrough</button>
      <HelpCenter owner="sample-owner" open={open} close={() => setOpen(false)} />
    </>;
  }
  return render(<MemoryRouter initialEntries={[path]}><Fixture /></MemoryRouter>);
}

test('page guide supports Next, Back, Restart and Escape when targets are missing', () => {
  mount('/cases');
  fireEvent.click(screen.getByRole('button', { name: 'Guide for this page' }));
  const tour = within(screen.getByRole('region', { name: 'Guided walkthrough' }));
  expect(tour.getByText('Step 1 of 4')).toBeTruthy();
  fireEvent.click(tour.getByRole('button', { name: 'Next' }));
  expect(tour.getByRole('heading', { name: 'Add a petition, hearing or stage update' })).toBeTruthy();
  fireEvent.click(tour.getByRole('button', { name: 'Back' }));
  expect(tour.getByText('Step 1 of 4')).toBeTruthy();
  fireEvent.click(tour.getByRole('button', { name: 'Next' }));
  fireEvent.click(tour.getByRole('button', { name: 'Restart walkthrough' }));
  expect(tour.getByText('Step 1 of 4')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('region', { name: 'Guided walkthrough' })).toBeNull();
});

test('welcome is optional and remembered per account; portal tour can still be opened and skipped', () => {
  const view = mount('/dashboard', false);
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss welcome' }));
  expect(localStorage.getItem('nyaydesk:walkthrough:sample-owner')).toBe('dismissed');
  view.unmount();
  mount('/dashboard', false);
  expect(screen.queryByLabelText('Optional NyayDesk tour')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Help & walkthrough' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start portal tour' }));
  expect(screen.getByText('Step 1 of 9')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Skip walkthrough' }));
  expect(screen.queryByRole('region', { name: 'Guided walkthrough' })).toBeNull();
});

test('plain-language results can jump to another page and spotlight the requested feature', () => {
  mount();
  fireEvent.click(screen.getByRole('tab', { name: 'Find help' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Ask or find help' }), {
    target: { value: 'hide my 10% advocate fee before sending PDF to client' },
  });
  expect(screen.getByRole('article').textContent).toContain('Keep advocate fees out of client copies');
  fireEvent.click(screen.getByRole('button', { name: 'Show me on screen' }));
  expect(screen.getByText('/recoveries')).toBeTruthy();
  const tour = within(screen.getByRole('region', { name: 'Guided walkthrough' }));
  expect(tour.getByText('Step 1 of 1')).toBeTruthy();
  fireEvent.click(tour.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('region', { name: 'Guided walkthrough' })).toBeNull();
});
