import {useRef} from 'react';
import {fireEvent,render,screen} from '@testing-library/react';
import {AccordionActions} from './AccordionActions';
beforeAll(()=>{window.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}};});

test('expands and collapses only its own sections without losing input values',()=>{
  function Form(){const target=useRef<HTMLDivElement>(null);return <><details open data-testid="outside"><summary>Outside</summary></details><div ref={target}><AccordionActions target={target}/><details open data-testid="inside"><summary>Bill</summary><input aria-label="Bill name" defaultValue="Saved value"/></details><details><summary>Recipient</summary></details></div></>;}
  render(<Form/>);
  fireEvent.click(screen.getByRole('button',{name:'Sections'}));
  fireEvent.click(screen.getByRole('menuitem',{name:'Collapse all'}));
  expect((screen.getByTestId('inside') as HTMLDetailsElement).open).toBe(false);
  expect((screen.getByTestId('outside') as HTMLDetailsElement).open).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Sections'}));
  fireEvent.click(screen.getByRole('menuitem',{name:'Expand all'}));
  expect((screen.getByTestId('inside') as HTMLDetailsElement).open).toBe(true);
  expect((screen.getByLabelText('Bill name') as HTMLInputElement).value).toBe('Saved value');
});
