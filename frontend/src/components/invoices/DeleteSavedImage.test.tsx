import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {DeleteSavedImage} from './DeleteSavedImage';
import {assets} from '../../services/api';
import {assetSchema} from '../../models/invoice';
jest.mock('../../services/api',()=>({assets:{delete:jest.fn()},errorText:String}));
beforeAll(()=>{HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};});
test('requires confirmation, archives through the existing API and updates the saved choices',async()=>{
 const asset=assetSchema.parse({id:'logo',kind:'logo',status:'complete',name:'Example logo',mime:'image/png',size:10,checksum:'a'.repeat(64),createdAt:'2026-12-13T00:00:00Z',storageKey:'assets/logo.png'});
 const removed=jest.fn();(assets.delete as jest.Mock).mockResolvedValue(undefined);
 render(<DeleteSavedImage asset={asset} removed={removed}/>);
 fireEvent.click(screen.getByRole('button',{name:'Delete saved logo'}));
 const dialog=screen.getByRole('alertdialog');
 expect(dialog.textContent).toContain('Bills and earlier versions that already use it will keep their image.');
 expect(assets.delete).not.toHaveBeenCalled();
 fireEvent.click(within(dialog).getByRole('button',{name:'Delete saved image'}));
 await waitFor(()=>expect(removed).toHaveBeenCalledWith('logo'));
 expect(assets.delete).toHaveBeenCalledWith('logo');
});
