import {useEffect,useId,useRef} from 'react';
import messageApi from 'antd/lib/message';
import CloseOutlined from '@ant-design/icons/CloseOutlined';
export function Notification({message,kind='notice',onDismiss}:{message:string;kind?:'notice'|'error';onDismiss?:()=>void}){
 const [api,holder]=messageApi.useMessage(),key=useId(),shown=useRef(''),dismiss=useRef(onDismiss);dismiss.current=onDismiss;
 useEffect(()=>{
  if(!message){api.destroy(key);shown.current='';return;}
  let cancelled=false;
  queueMicrotask(()=>{if(cancelled||shown.current===message)return;shown.current=message;api.open({key,type:kind==='error'?'error':'success',duration:6,content:<div className="studio-toast"><span>{message}</span><button type="button" aria-label="Dismiss notification" onClick={()=>{api.destroy(key);dismiss.current?.();}}><CloseOutlined/></button></div>,onClose:()=>dismiss.current?.()});});
  return()=>{cancelled=true;};
 },[api,key,message,kind]);
 return <>{holder}</>;
}
