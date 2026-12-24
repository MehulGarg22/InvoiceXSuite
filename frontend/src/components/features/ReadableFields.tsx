import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
type Control=HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement;
type Value={id:number;control:Control;parent:HTMLElement;text:string};
/** Native inputs retain their keyboard behavior. Long values remain readable below them. */
export function ReadableFields(){
 const [values,setValues]=useState<Value[]>([]);
 useEffect(()=>{
  const ids=new WeakMap<Element,number>(),observed=new Set<Element>(),canvas=document.createElement('canvas'),context=canvas.getContext('2d');let nextId=0,frame=0;
  function schedule(){if(!frame)frame=requestAnimationFrame(scan);}
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(schedule):{observe() {},unobserve() {},disconnect() {}};
  function scan(){
   frame=0;const next:Value[]=[],controls=[...document.querySelectorAll<Control>('input,select:not([data-bill-inline]),textarea:not([data-bill-inline])')],current=new Set<Element>(controls);
   for(const node of observed)if(!current.has(node)){resize.unobserve(node);observed.delete(node);}
   for(const control of controls){
    if(!observed.has(control)){resize.observe(control);observed.add(control);}
    if(!control.isConnected||!control.getClientRects().length)continue;
    if(control instanceof HTMLTextAreaElement){control.style.height='auto';control.style.height=Math.ceil(control.scrollHeight+2)+'px';continue;}
    if(control instanceof HTMLInputElement&&['password','hidden','checkbox','radio','range','color','button','submit','reset','image'].includes(control.type))continue;
    const text=control instanceof HTMLSelectElement?control.selectedOptions[0]?.textContent??'':control.type==='file'?control.files?.[0]?.name??'':control.value;
    if(!text||!context)continue;
    const style=getComputedStyle(control);context.font=style.font;
    const right=parseFloat(style.paddingRight||'0'),width=control.clientWidth-parseFloat(style.paddingLeft||'0')-right-(control instanceof HTMLSelectElement?Math.max(0,24-right):8);
    const tooLong=context.measureText(text).width>Math.max(0,width);
    const parent=control.closest('label')??control.parentElement;
    if(tooLong&&parent){if(!ids.has(control))ids.set(control,++nextId);next.push({id:ids.get(control)!,control,parent,text});}
   }
   setValues(before=>before.length===next.length&&before.every((v,i)=>v.control===next[i].control&&v.parent===next[i].parent&&v.text===next[i].text)?before:next);
  }
  const observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['value','selected','open','hidden']});
  document.addEventListener('input',schedule,true);document.addEventListener('change',schedule,true);document.addEventListener('toggle',schedule,true);window.addEventListener('resize',schedule);schedule();
  return()=>{cancelAnimationFrame(frame);observer.disconnect();resize.disconnect();document.removeEventListener('input',schedule,true);document.removeEventListener('change',schedule,true);document.removeEventListener('toggle',schedule,true);window.removeEventListener('resize',schedule);};
 },[]);
 return <>{values.filter(v=>v.parent.isConnected).map(value=>createPortal(<span className="complete-field-value" aria-hidden="true">{value.text}</span>,value.parent,String(value.id)))}</>;
}
