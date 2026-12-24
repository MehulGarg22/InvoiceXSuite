import { DndContext, PointerSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection } from '@dnd-kit/core';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, GripVertical, RotateCcw } from 'lucide-react';
import { createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';
import type { LayoutAlignment, LayoutBlock, LayoutGroup, Snapshot } from '../../models/invoice';
import { blockAlignment, fixedBillAlignment, layoutBlocks, moveLayoutBlock } from './documentLayout';

const labels: Record<LayoutBlock, string> = {
  letterhead:'Letterhead', contacts:'Contact lines', addresses:'Address lines', addressee:'Billing information',
  cover:'Cover note', section:'Section heading', logo:'Logo', issuer:'Issuer name and designation', title:'Document title',
  mobile:'Mobile', email:'Email', office:'Office address', residence:'Residence address', recipient:'Recipient', metadata:'Bill metadata',
  notes:'Notes', terms:'Terms', bank:'Bank details', closing:'Signature and closing', signOff:'Closing line', signatory:'Signer name',
  designation:'Signer designation', signature:'Signature', stamp:'Stamp',
};
const alignments = [{value:'left',Icon:AlignLeft},{value:'center',Icon:AlignCenter},{value:'right',Icon:AlignRight}] as const;
type LayoutContext = { snapshot: Snapshot; selected?: LayoutBlock; select: (block: LayoutBlock) => void; change: (snapshot: Snapshot) => void };
const context = createContext<LayoutContext | undefined>(undefined);
const siblingCollision: CollisionDetection = args =>
  closestCenter({...args,droppableContainers:args.droppableContainers.filter(item=>item.data.current?.group===args.active.data.current?.group)});

export function BillLayoutEditor({enabled,snapshot,change,children}: {enabled:boolean;snapshot:Snapshot;change:(s:Snapshot)=>void;children:ReactNode}) {
  const [selected,select]=useState<LayoutBlock>();
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}));
  return <context.Provider value={enabled?{snapshot,selected,select,change}:undefined}>
    <DndContext sensors={sensors} collisionDetection={siblingCollision} onDragEnd={({active,over,activatorEvent,delta})=>{
      const block=active.id as LayoutBlock, group=active.data.current?.group as LayoutGroup;
      const paper=document.querySelector('.bill-sheet[data-layout-edit=true]')?.getBoundingClientRect();
      if (!group || !paper) return;
      let alignment: LayoutAlignment | undefined;
      if (!fixedBillAlignment(snapshot,block) && activatorEvent instanceof PointerEvent && Math.abs(delta.x)>=20) {
        const lane=(activatorEvent.clientX+delta.x-paper.left)/paper.width;
        alignment=lane<1/3?'left':lane>2/3?'right':'center';
      }
      const target=over && over.id!==block && Math.abs(delta.y)>=12 ? over.id as LayoutBlock : undefined;
      if (target || alignment) change(moveLayoutBlock(snapshot,group,block,{target,alignment}));
      select(block);
    }}>{children}</DndContext>
  </context.Provider>;
}

export function LayoutBlocks({value, group, items}: {value:Snapshot; group:LayoutGroup; items:Partial<Record<LayoutBlock,ReactElement | false>>}) {
  const editing=useContext(context);
  const blocks=layoutBlocks(value,group,items).filter(item=>item.content!==false);
  return <>{blocks.map(({block,content},index)=>editing
    ? <LayoutFrame key={block} group={group} block={block} before={blocks[index-1]?.block}
        after={blocks[index+1]?.block} editing={editing}>{content}</LayoutFrame>
    : <div className="bill-layout-block" data-layout-block={block} data-layout-align={blockAlignment(value,block)} key={block}>{content}</div>)}</>;
}

function LayoutFrame({group, block, before, after, editing, children}: {
  group:LayoutGroup; block:LayoutBlock; before?:LayoutBlock; after?:LayoutBlock; editing:LayoutContext; children:ReactNode;
}) {
  const {snapshot,selected,select,change}=editing;
  const {setNodeRef:drop}=useDroppable({id:block,data:{group}});
  const {setNodeRef:drag,setActivatorNodeRef,attributes,listeners,transform,isDragging}=useDraggable({id:block,data:{group}});
  const isSelected=selected===block, label=labels[block], alignment=blockAlignment(snapshot,block);
  const position=(target?: LayoutBlock)=>{if(target) change(moveLayoutBlock(snapshot,group,block,{target}));};
  return <div ref={node=>{drop(node);drag(node);}} className="bill-layout-block" data-layout-block={block}
    data-layout-align={alignment} data-selected={isSelected} data-dragging={isDragging}
    style={transform ? {transform:'translateY('+transform.y+'px)'} : undefined}>
    <div className="bill-layout-handle">
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={'Position '+label} aria-expanded={isSelected} onClick={()=>select(block)}>
        <GripVertical size={15} aria-hidden="true" />{label}
      </button>
    </div>
    {isSelected && <div className="bill-layout-controls" role="group" aria-label={label+' position'}>
      {!fixedBillAlignment(snapshot,block)&&alignments.map(({value,Icon})=><button key={value} type="button" aria-pressed={alignment===value}
        onClick={()=>change(moveLayoutBlock(snapshot,group,block,{alignment:value}))}>
        <Icon size={15} aria-hidden="true" />{value[0].toUpperCase()+value.slice(1)}
      </button>)}
      <button type="button" disabled={!before} onClick={()=>position(before)}><ArrowUp size={15} aria-hidden="true" />Up</button>
      <button type="button" disabled={!after} onClick={()=>position(after)}><ArrowDown size={15} aria-hidden="true" />Down</button>
      <button type="button" onClick={()=>change(moveLayoutBlock(snapshot,group,block,{reset:true}))}><RotateCcw size={15} aria-hidden="true" />Reset</button>
    </div>}
    {children}
  </div>;
}
