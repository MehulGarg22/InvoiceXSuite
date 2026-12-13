import {useEffect,useState,type RefObject} from 'react';
export function AccordionActions({target}:{target:RefObject<HTMLElement|null>}){
 const [available,setAvailable]=useState(false);
 useEffect(()=>{
  const element=target.current;if(!element)return;
  const refresh=()=>setAvailable(element.querySelectorAll('details').length>1);refresh();
  const observer=new MutationObserver(refresh);observer.observe(element,{childList:true,subtree:true});return()=>observer.disconnect();
 },[target]);
 if(!available)return null;
 return <div className="actions accordion-actions" aria-label="Section controls"><button type="button" onClick={()=>target.current?.querySelectorAll('details').forEach(s=>{s.open=false;})}>Collapse all</button><button type="button" onClick={()=>target.current?.querySelectorAll('details').forEach(s=>{s.open=true;})}>Expand all</button></div>;
}
