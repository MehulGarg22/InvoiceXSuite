import {useEffect,useState,type ReactNode} from 'react';
import {Popover,PopoverButton,PopoverPanel} from '@headlessui/react';
import {UserCircleIcon} from '@heroicons/react/24/outline';
import {getSession} from '../loginAuth/auth';
import {profileApi,profileEnabled,type AccountImage} from '../../services/profileApi';
import {errorText} from '../../services/apiClient';
import {CustomModal} from './customModal';
import {SectionLoading} from '../invoices/ContentLoading';
export function AccountProfile({onDefaultProfile,appearance}:{onDefaultProfile?:()=>void;appearance?:ReactNode}={}){
 const [open,setOpen]=useState(false),[account,setAccount]=useState({name:'Your account',email:''}),[image,setImage]=useState<AccountImage>({assetId:null,url:null,version:0}),[src,setSrc]=useState(''),[busy,setBusy]=useState(false),[failure,setFailure]=useState('');
 const [accountLoading,setAccountLoading]=useState(true),[profileLoading,setProfileLoading]=useState(profileEnabled);
 const [loadedImage,setLoadedImage]=useState<AccountImage>();
 useEffect(()=>{
  let active=true;
  void getSession().then(session=>{
   const claims=session?.getIdToken().decodePayload();
   if(active&&claims)setAccount({name:claims.name||'Your account',email:claims.email||''});
  }).catch(()=>{}).finally(()=>{if(active)setAccountLoading(false);});
  if(profileEnabled)void profileApi.get().then(value=>{if(active)setImage(value);})
   .catch(()=>{if(active)setFailure('Your profile photo could not be loaded.');})
   .finally(()=>{if(active)setProfileLoading(false);});
  return()=>{active=false;};
 },[]);
 useEffect(()=>{
  let active=true, url='';
  setSrc('');
  if(profileEnabled&&image.url)void profileApi.download(image).then(blob=>{
   if(active&&blob){url=URL.createObjectURL(blob);setSrc(url);}
  }).catch(()=>{if(active)setFailure('Your profile photo could not be loaded.');})
   .finally(()=>{if(active)setLoadedImage(image);});
  return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[image]);
 const photoLoading=profileLoading||Boolean(image.url&&loadedImage!==image);
 async function run(action:()=>Promise<AccountImage>){setBusy(true);setFailure('');try{setImage(await action());}catch(error){setFailure(errorText(error));if(profileEnabled)profileApi.get().then(setImage).catch(()=>{});}finally{setBusy(false);}}
 const avatar=photoLoading?<span className="page-skeleton-block account-avatar-placeholder" aria-hidden="true"/>:src?<img src={src} alt=""/>:<UserCircleIcon width={25}/>;
 return <>{onDefaultProfile?<Popover as="div" className="account-menu-anchor">
 <PopoverButton type="button" className="account-avatar icon" data-guide="account" aria-label="My account" title="Account and appearance">{avatar}</PopoverButton>
 <PopoverPanel focus className="account-utility-menu" role="dialog" aria-label="Account and appearance">{({close})=><>
  <button type="button" onClick={()=>{close();setOpen(true);}}>My account</button>
  <button type="button" onClick={()=>{close();onDefaultProfile();}}>My Default Profile</button>
  {appearance&&<div className="account-appearance">{appearance}</div>}
 </>}</PopoverPanel></Popover>:<button type="button" className="account-avatar icon" aria-label="My account" onClick={()=>setOpen(true)}>{avatar}</button>}
 {open&&<CustomModal title="My account" close={()=>setOpen(false)} busy={busy}>
  {accountLoading||photoLoading?<SectionLoading label="Loading your account…" />:<div className="stack account-profile">
  <div className="account-profile-heading">{src?<img src={src} alt="Your profile"/>:<UserCircleIcon width={64}/>}<div><h2>{account.name}</h2>{account.email&&<p>{account.email}</p>}</div></div>
  {profileEnabled?<><label>Profile photo<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void run(()=>profileApi.upload(file,image.version));}}/></label><p className="muted">PNG or JPEG, up to 2 MiB.</p>{image.assetId&&<button disabled={busy} onClick={()=>void run(()=>profileApi.remove(image.version))}>Remove profile photo</button>}</>:<p className="muted">Profile photo editing will be available after the account update is published.</p>}
  {failure&&<p role="alert" className="notice error">{failure}</p>}
 </div>}</CustomModal>}</>;
}
