import type {ReactNode} from 'react';
export function RegisterSummaryTable<T extends {id:string;highlighted:boolean}>({title,scope,kind,rows,numbers,selecting,selected,setSelected,toggleSelection,headings,children}: {
 title:string;scope:string;kind:'petition'|'recovery';rows:readonly T[];numbers:ReadonlyMap<string,number>;
 selecting:boolean;selected:ReadonlySet<string>;setSelected:(value:Set<string>)=>void;toggleSelection:(id:string)=>void;
 headings:readonly string[];children:(row:T)=>ReactNode;
}) {
 const all=rows.length>0&&rows.every(row=>selected.has(row.id)),some=rows.some(row=>selected.has(row.id));
 return <section className="register-summary-frame" aria-label={title}>
  <header className="register-summary-heading"><div><h2>{title}</h2><p>{scope}</p></div><span>Amounts in INR</span></header>
  <table className="register-summary-table"><caption className="sr-only">{kind==='petition'?'MSME Petitions':'MSME Recovery'} · {scope} · INR</caption>
   <colgroup>{selecting&&<col className="register-select-column"/>}<col className="register-number-column"/>{headings.map(heading=><col key={heading}/>)}</colgroup>
   <thead><tr>{selecting&&<th scope="col"><label className="check selection-target"><input type="checkbox" aria-label={'Select all displayed '+(kind==='petition'?'petitions':'recoveries')} checked={all} ref={node=>{if(node)node.indeterminate=some&&!all;}} onChange={e=>setSelected(e.target.checked?new Set(rows.map(row=>row.id)):new Set())}/></label></th>}<th scope="col">S. No.</th>{headings.map(heading=><th scope="col" key={heading}>{heading}</th>)}</tr></thead>
   <tbody>{rows.map(row=><tr key={row.id}>{selecting&&<td className="register-row-selection"><label className="check selection-target"><input type="checkbox" aria-label={'Select '+kind+' '+numbers.get(row.id)} checked={selected.has(row.id)} onChange={()=>toggleSelection(row.id)}/></label></td>}<td className="register-row-number">{numbers.get(row.id)}{row.highlighted&&<span className="register-priority" title="Priority">★<span className="sr-only">Priority</span></span>}</td>{children(row)}</tr>)}</tbody>
  </table>
 </section>;
}
