import type {ReactNode} from 'react';
import Modal from 'antd/lib/modal';
export function CustomModal({title,children,close,busy=false}:{title:string;children:ReactNode;close:()=>void;busy?:boolean}){
 return <Modal title={title} open onCancel={()=>{if(!busy)close();}} footer={null} width={560} destroyOnClose maskClosable={!busy} keyboard={!busy} closable={!busy} className="studio-modal" styles={{body:{maxHeight:'72dvh',overflowY:'auto',paddingBlock:12}}}>{children}</Modal>;
}
