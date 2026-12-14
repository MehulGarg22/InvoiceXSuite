import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { settingsSchema } from '../../models/invoice';
import { settings } from '../../services/api';
import { Screen, Workspace, WorkspaceBootstrap } from './Workspace';
import { LoadingScreen } from './LoadingScreen';
jest.mock('../loginAuth/auth', () => ({ getSession: async () => null }));
jest.mock('../../services/profileApi', () => ({ profileEnabled: true, profileApi: { get: async () => ({ assetId: null, url: null, version: 0 }) } }));
jest.mock('../loginAuth/authContext', () => ({ useAuth: () => ({ owner: 'synthetic-owner', isLoading: false, signOut: jest.fn() }) }));
jest.mock('../../services/api', () => ({ settings: { get: jest.fn(), update: jest.fn() }, errorText: String }));
jest.mock('./DefaultProfileDialog', () => ({ DefaultProfileDialog: ({ close }: { close: () => void }) => <div role="dialog" aria-label="My Default Profile"><button onClick={close}>Close profile</button></div> }));
let media: { matches: boolean; addEventListener: jest.Mock; removeEventListener: jest.Mock };
beforeAll(() => {
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
beforeEach(() => {
  media = { matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() };
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: jest.fn(() => media) });
  (settings.get as jest.Mock).mockResolvedValue(settingsSchema.parse({}));
  document.body.style.overflow = 'auto';
});
function Destination() { const route = useLocation(); return <main id="main" tabIndex={-1}><h1>Example page</h1><output data-testid="location">{route.pathname + route.search}</output></main>; }
async function open() {
  render(<MemoryRouter initialEntries={['/dashboard']}><WorkspaceBootstrap><Routes><Route element={<Workspace />}><Route path="*" element={<Destination />} /></Route></Routes></WorkspaceBootstrap></MemoryRouter>);
  const button = await screen.findByRole('button', { name: 'Open navigation menu' });
  button.focus(); await act(async () => { fireEvent.click(button); });
  return { button, drawer: screen.getByRole('dialog', { name: 'Navigation menu' }) };
}
test('drawer exposes every sidebar action, exposes an accessible modal, and dismisses on Escape with focus restored', async () => {
  const { button, drawer } = await open();
  expect(button.getAttribute('aria-expanded')).toBe('true'); expect(drawer.getAttribute('aria-modal')).toBe('true');
  for (const name of ['Bills & Invoices', 'MSME Petitions', 'MSME Recovery', 'Client Reports', 'Saved Company Clients', 'Bill backups']) expect(within(drawer).getByRole('link', { name })).toBeTruthy();
  expect(within(drawer).getByRole('button', { name: 'My Default Profile' })).toBeTruthy();
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.keyDown(drawer.closest('.ant-drawer')!, { key: 'Escape', code: 'Escape', keyCode: 27 });
  expect(screen.queryByRole('dialog')).toBeNull(); expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(button); expect(document.body.style.overflow).toBe('auto');
});
test.each([['Bills & Invoices', '/dashboard?status=all'], ['MSME Petitions', '/cases'], ['MSME Recovery', '/recoveries'], ['Client Reports', '/reports'], ['Saved Company Clients', '/dashboard?action=clients'], ['Bill backups', '/dashboard?action=backup']])('navigates through %s and closes automatically', async (name, expected) => {
  const { drawer } = await open();
  fireEvent.click(within(drawer).getByRole('link', { name }));
  expect(screen.queryByRole('dialog')).toBeNull(); expect(screen.getByTestId('location').textContent).toBe(expected);
});
test('opens My Default Profile from the drawer after closing navigation', async () => {
  const { drawer } = await open(); fireEvent.click(within(drawer).getByRole('button', { name: 'My Default Profile' }));
  expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'My Default Profile' })).toBeTruthy();
});
test('backdrop taps dismiss the drawer', async () => {
  const { drawer } = await open(); fireEvent.click(document.querySelector('.ant-drawer-mask')!);
  expect(screen.queryByRole('dialog')).toBeNull();
});
test('returning to desktop closes the mobile drawer and restores scrolling', async () => {
  await open(); media.matches = false;
  act(() => media.addEventListener.mock.calls.forEach(call => call[1]()));
  expect(screen.queryByRole('dialog')).toBeNull(); expect(document.body.style.overflow).toBe('auto');
});

test('the drawer includes theme and sign-out controls as well as navigation', async () => {
  const { drawer } = await open();
  expect(within(drawer).getByLabelText('Theme')).toBeTruthy();
  expect(within(drawer).getByRole('button', { name: 'Sign out' })).toBeTruthy();
});

test('theme failures are visible and dismissible inside the mobile drawer', async () => {
  (settings.update as jest.Mock).mockRejectedValue(new Error('Theme could not be saved.'));
  const { drawer } = await open();
  fireEvent.change(within(drawer).getByLabelText('Theme'), { target: { value: 'dark' } });
  expect((await within(drawer).findByRole('alert')).textContent).toContain('Theme could not be saved.');
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  fireEvent.click(within(drawer).getByRole('button', { name: 'Dismiss notification' }));
  expect(within(drawer).queryByRole('alert')).toBeNull();
});


test('NyayDesk branding remains in navigation and the uncluttered footer', async () => {
  const { drawer } = await open();
  const sidebar = screen.getByRole('complementary', { name: 'Workspace navigation' });
  expect(within(sidebar).getByRole('link', { name: 'NyayDesk' })).toBeTruthy();
  expect(within(drawer).getByRole('link', { name: 'NyayDesk' })).toBeTruthy();
  const footer = screen.getByRole('contentinfo');
  expect(within(footer).getByText('NyayDesk')).toBeTruthy();
  expect(within(footer).queryByRole('link', { name: 'Third-party notices' })).toBeNull();
});

test('My Default Profile is outside primary navigation and grouped with chamber settings', async () => {
  const { drawer } = await open();
  const sidebar = screen.getByRole('complementary', { name: 'Workspace navigation' });
  expect(within(sidebar).queryByRole('button', { name: 'My Default Profile' })).toBeNull();
  const primary = drawer.querySelector('.navigation-drawer-links') as HTMLElement;
  expect(within(primary).queryByRole('button', { name: 'My Default Profile' })).toBeNull();
  const preferences = within(drawer).getByRole('region', { name: 'Chamber Settings' });
  expect(within(preferences).getByRole('heading', { name: 'Chamber Settings' })).toBeTruthy();
  expect(within(preferences).getByRole('button', { name: 'My Default Profile' })).toBeTruthy();
  expect(within(preferences).getByLabelText('Theme')).toBeTruthy();
  expect(within(preferences).getByRole('button', { name: 'Sign out' })).toBeTruthy();
});

test('desktop profile control lives in the utility bar and opens the existing profile modal', async () => {
  const { drawer } = await open();
  fireEvent.keyDown(drawer.closest('.ant-drawer')!, { key: 'Escape', code: 'Escape', keyCode: 27 });
  const tools = document.querySelector('.app-bar .app-tools') as HTMLElement;
  expect(within(tools).queryByRole('button', { name: 'My Default Profile' })).toBeNull();
  fireEvent.click(within(tools).getByRole('button', { name: 'My account' }));
  const profile = within(screen.getByRole('dialog', { name: 'Account and appearance' })).getByRole('button', { name: 'My Default Profile' });
  expect(within(tools).getByLabelText('Theme')).toBeTruthy();
  expect(within(tools).getByRole('button', { name: 'Sign out' })).toBeTruthy();
  profile.focus(); fireEvent.click(profile);
  expect(screen.getByRole('dialog', { name: 'My Default Profile' })).toBeTruthy();
});

test('login and loading copy describe the NyayDesk chamber workspace', () => {
  const { unmount } = render(<MemoryRouter><Screen title="Sign in"><p>Synthetic sign-in content</p></Screen></MemoryRouter>);
  const story = screen.getByRole('region', { name: 'About NyayDesk' });
  expect(within(story).getByRole('link', { name: 'NyayDesk' })).toBeTruthy();
  expect(story.textContent).toContain('Bills, MSME petitions and recoveries');
  unmount(); render(<LoadingScreen />);
  expect(screen.getByRole('status').textContent).toBe('Opening NyayDesk…');
  expect(screen.getByText('Preparing your bills, petitions and recoveries.')).toBeTruthy();
});


test('bill creation shortcut is absent from sidebar and drawer while bill navigation stays available', async () => {
  const { drawer } = await open();
  const sidebar = screen.getByRole('complementary', { name: 'Workspace navigation' });
  for (const surface of [sidebar, drawer]) {
    expect(within(surface).queryByRole('link', { name: 'New Bill' })).toBeNull();
    expect(within(surface).getByRole('link', { name: 'Bills & Invoices' }).getAttribute('href')).toBe('/dashboard?status=all');
  }
  expect(screen.getByRole('group', { name: 'Chamber utilities' })).toBeTruthy();
});


test('desktop navigation places Client Reports immediately below MSME Recovery', async () => {
  await open();
  const sidebar = screen.getByRole('complementary', { name: 'Workspace navigation' });
  const recovery = within(sidebar).getByRole('link', { name: 'MSME Recovery' });
  expect(recovery.nextElementSibling).toBe(within(sidebar).getByRole('link', { name: 'Client Reports' }));
});
