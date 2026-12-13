import Skeleton from 'antd/lib/skeleton';
export function ModernSkeleton({rows=3}:{rows?:number}){return <div className="modern-skeleton" aria-hidden="true"><Skeleton active title={false} paragraph={{rows,width:Array.from({length:rows},(_,index)=>index%2?'70%':'100%')}}/></div>;}
