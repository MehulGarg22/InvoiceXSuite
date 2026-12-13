import {useEffect,useState,type RefObject} from 'react';
import {Menu,MenuButton,MenuItems,MenuItem} from '@headlessui/react';
import {ChevronDown} from 'lucide-react';
export function AccordionActions({target}:{target:RefObject<HTMLElement|null>}){
 const [available,setAvailable]=useState(false);
 useEffect(()=>{
  const element=target.current;if(!element)return;
  const refresh=()=>setAvailable(element.querySelectorAll('details').length>1);refresh();
  const observer=new MutationObserver(refresh);observer.observe(element,{childList:true,subtree:true});return()=>observer.disconnect();
 },[target]);
 if(!available)return null;
 return <Menu as="div" className="accordion-actions" aria-label="Section controls"><MenuButton type="button">Sections<ChevronDown size={14} aria-hidden="true"/></MenuButton><MenuItems modal={false} className="section-actions-menu"><MenuItem><button type="button" onClick={()=>target.current?.querySelectorAll('details').forEach(s=>{s.open=false;})}>Collapse all</button></MenuItem><MenuItem><button type="button" onClick={()=>target.current?.querySelectorAll('details').forEach(s=>{s.open=true;})}>Expand all</button></MenuItem></MenuItems></Menu>;
}
