import {createRoot} from 'react-dom/client';
import {useEffect,useState} from 'react';
import {useVoice} from './voice';
import {Records} from './Records';
import './style.css';

type Health={cloud_configured:boolean;database_configured:boolean;model:string};
type Tab='voice'|'customers'|'stock';
const tabs=[['voice','Counter'],['customers','Customers'],['stock','Stock']] as const;
function NavIcon({tab}:{tab:Tab}){
 if(tab==='voice')return <Mic/>;
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tab==='customers'?<><circle cx="10" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M17 5a3 3 0 0 1 0 6m2 3a4 4 0 0 1 2 4v2"/></>:<><path d="m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10M7.5 5l9 4"/></>}</svg>;
}
function Mic({stop=false}:{stop?:boolean}){
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">{stop?<rect x="6" y="6" width="12" height="12" rx="1.6" fill="currentColor"/>:<g stroke="currentColor" strokeWidth="1.65" strokeLinecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-3 0h6"/></g>}</svg>;
}
function App(){
 const {ui,connect,speak,approve,discard}=useVoice();
 const [health,setHealth]=useState<Health>();
 const [tab,setTab]=useState<Tab>('voice');
 useEffect(()=>{fetch('/health').then(r=>r.ok?r.json():Promise.reject()).then(setHealth).catch(()=>{});},[]);
 const d=ui.draft;
 const inTurn=ui.phase==='listening'||ui.phase==='thinking';
 const connected=ui.model&&ui.phase!=='offline';
 const primaryText={offline:'Connect voice',connecting:'Cancel connection',ready:ui.remaining?'Start speaking':'End session',listening:'Finish speaking',thinking:'Checking…'}[ui.phase];
 const action=ui.phase==='listening'||(ui.phase==='ready'&&ui.remaining>0)?speak:connect;
 const idle=ui.phase==='offline'&&ui.notice==='Connect when you’re ready. Your microphone starts off.';
 return <>
 <header className="top"><div className="bar">
  <a href="/" className="brand"><span className="brand-mark" aria-hidden="true">₹</span>Merchant AI</a>
  <span className="workspace-caption">KIRANA WORKSPACE</span>
  <nav className="nav" aria-label="Workspace">{tabs.map(([key,label])=><button key={key} aria-current={tab===key?'page':undefined} disabled={inTurn&&key!==tab} onClick={()=>setTab(key)}><NavIcon tab={key}/>{label}</button>)}</nav>
  <p className="sidebar-foot"><span className="status-dot"/> Sample shop</p>
 </div></header>
 <main>
 {tab==='voice'?<>
 <div className="page-heading"><div><p className="eyebrow">KIRANA LEDGER</p><h1>Shop counter</h1><p>Record udhaari, check a balance, or draft a reminder.</p></div><span className="sample-label">Sample data</span></div>
 <div className="counter-grid">
 <section className="pane review" aria-labelledby="review-title" aria-live="polite">
  <div className="draft-head"><div><h2 id="review-title">{d?.kind==='reminder'?'Review reminder':'Udhaari slip'}</h2>{d&&<p>{d.customer}</p>}</div>
  <span className="slip-label">{d?(ui.held?'Needs clarification':'Not saved'):ui.receipt?.status==='posted'?'Saved':'No draft'}</span></div>
  {d?.kind==='sale'?<>
   <table className="slip-lines"><thead><tr><th scope="col">Item</th><th scope="col">Quantity</th><th scope="col">Amount</th></tr></thead>
    <tbody>{d.lines?.map(line=><tr key={line.sku}><th scope="row">{line.product}<small>{line.unit_price} / {line.unit}</small></th><td>{line.quantity} {line.unit}</td><td>{line.amount}</td></tr>)}</tbody>
    <tfoot><tr><th scope="row" colSpan={2}>This slip</th><td>{d.amount}</td></tr></tfoot>
   </table>
   <dl className="balance"><div><dt>Current balance</dt><dd>{d.previous_balance}</dd></div><div><dt>After approval</dt><dd>{d.new_balance}</dd></div></dl>
  </>:d?<><p className="message-preview">{d.message}</p><p className="muted">No message will be sent.</p></>:ui.receipt?.status==='posted'?
   <div className="saved-slip" role="status"><strong>{ui.receipt.receipt}</strong><p>{ui.receipt.customer} · {ui.receipt.amount}</p><p>New balance: <b>{ui.receipt.balance}</b></p></div>:
   <div className="empty-slip"><p>Say the customer’s name and what they’re taking on credit.</p><p>Items appear here before anything is saved.</p></div>}
  {d&&<div className="review-buttons"><button className="primary" disabled={ui.phase!=='ready'||ui.held} onClick={approve}>{d.kind==='sale'?'Approve and save slip':'Approve test reminder'}</button><button className="secondary" disabled={ui.phase!=='ready'} onClick={discard}>Discard</button></div>}
  {ui.receipt&&ui.receipt.status!=='posted'&&ui.receipt.status!=='busy'&&<p className="receipt" role="status">{ui.receipt.message}</p>}
 </section>
 <div className="voice-column">
 <section className="voice pane" aria-labelledby="voice-title">
  <div className="voice-title"><div><h2 id="voice-title">Voice entry</h2><p className="muted">Hindi or Hinglish</p></div>{connected&&<button className="text-button" disabled={inTurn} onClick={connect}>Disconnect</button>}</div>
  <div className="voice-actions"><button className="mic-button" aria-label={primaryText} onClick={action} disabled={ui.phase==='thinking'||(!ui.remaining&&ui.phase==='ready')}><Mic stop={ui.phase==='listening'}/></button><div><p className="mic-label">{ui.phase==='ready'&&!ui.remaining?'Session limit reached':primaryText}</p><p role="status" className="voice-status">{idle?'Microphone off.':ui.notice}</p></div></div>
  {ui.input&&<div className="current-line"><span>Heard</span><p>{ui.input}</p></div>}
  {ui.output&&<div className="current-line"><span>Readback</span><p>{ui.output}</p></div>}
  {ui.issue&&<p className="entry-issue" role="status">{ui.issue}</p>}
 </section>
 <details className="fold demo-guide" open={!d&&!ui.receipt?true:undefined}><summary>What to say</summary><ol>
  <li>“Rahul Sharma ke naam do kilo cheeni aur do litre tel udhaar likho.”</li>
  <li>“Nahi, cheeni teen kilo kar do.”</li>
  <li>Review the slip, then approve it once.</li>
 </ol></details>
 </div></div>
 <details className="fold"><summary>Session activity</summary>
  {ui.events.length?<ul className="events">{ui.events.map(e=><li key={e.id}><b>{e.title}</b><span>{e.detail}</span></li>)}</ul>:<p className="muted">No actions in this session yet.</p>}
  <dl className="stats"><div><dt>Voice model</dt><dd>{health?.model??'Not available'}</dd></div><div><dt>Ledger</dt><dd>{health?.database_configured?'PostgreSQL':'Sample lookups only'}</dd></div><div><dt>First audio after end of turn</dt><dd>{ui.latency===null?'Not measured':ui.latency.toLocaleString()+' ms'}</dd></div></dl>
  {ui.usage!=null&&<details className="usage"><summary>Token usage</summary><pre>{JSON.stringify(ui.usage,null,2)}</pre></details>}
 </details>
 </>:<><div className="page-heading"><div><h1>{tab==='customers'?'Customers':'Stock'}</h1><p>{tab==='customers'?'Find customers by name, phone or email.':'See a separate price and count for each package size.'}</p></div><span className="sample-label">Sample data</span></div><Records key={tab} kind={tab} enabled={!!health?.database_configured}/></>}
 </main>
 </>;
}
createRoot(document.getElementById('root')!).render(<App/>);
