import {useState} from 'react';
import {fireEvent,render,screen} from '@testing-library/react';
import {RecipientForm} from './Review';
import {parseAddress,type Recipient,type Source,type SourcePage} from './model';

test('requires the missing state, then approves or removes the recipient directly',()=>{
  const raw='Synthetic Office\n12 Example Road\nExample Town (Example District) - 181102\nJAMMU & KASHMIR\nPh. 0121 2345678';
  const draft:Recipient={id:'synthetic-recipient',address:{...parseAddress(raw),state:''},raw,second:raw,
    checked:false,phoneReviewed:false,approved:false,excluded:false,copies:1,keepBoth:false};
  function Fixture() {
    const [entry,setEntry]=useState(draft);
    const page:SourcePage={number:1,excluded:false,recipients:[entry]};
    const source:Source={id:'source',file:new File([],'Synthetic PDF'),hash:'',status:'ready',excluded:false,pages:[page]};
    return <RecipientForm item={{source,page,entry,similar:[]}}
      update={address=>setEntry({...entry,address,approved:false})}
      approve={()=>setEntry({...entry,approved:true,excluded:false})}
      remove={()=>setEntry({...entry,approved:false,excluded:true})}/>;
  }
  render(<Fixture/>);
  const approve=screen.getByRole<HTMLButtonElement>('button',{name:/^Approve$/});
  expect(approve.disabled).toBe(true);
  expect(screen.getByText('Required · State or UT')).toBeTruthy();
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  expect(screen.getAllByRole('button').map(button=>button.textContent)).toEqual(['Approve','Remove']);

  fireEvent.change(screen.getByRole('textbox',{name:/State or UT/}),{target:{value:'JAMMU & KASHMIR'}});
  expect(approve.disabled).toBe(false);
  const phone=screen.getByRole('textbox',{name:/^Phone numbers/});
  fireEvent.change(phone,{target:{value:'01X 3456789'}});
  expect(approve.disabled).toBe(true);
  expect(phone.getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(phone,{target:{value:''}});
  expect(approve.disabled).toBe(false);
  fireEvent.click(approve);
  expect(screen.getByRole<HTMLButtonElement>('button',{name:/^Approved$/}).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:/^Remove$/}));
  expect(screen.getByRole<HTMLButtonElement>('button',{name:/^Remove$/}).disabled).toBe(true);
});
