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
  <a href="/" className="brand"><span className="brand-mark" aria-hidden="true"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M3 10v4M7 6v12M11 3v18M15 7v10M19 10v4"/></svg></span><span>Merchant AI<small> Bharat AI CRM</small></span></a>
  <span className="workspace-caption">WORKSPACE</span>
  <nav className="nav" aria-label="Workspace">{tabs.map(([key,label])=><button key={key} aria-current={tab===key?'page':undefined} disabled={inTurn&&key!==tab} onClick={()=>setTab(key)}><NavIcon tab={key}/>{label}</button>)}</nav>
  <div className="sidebar-foot"><span className="status-dot"/><span>Sample shop<small>Kirana workspace</small></span></div>
 </div></header>
 <main>
 {tab==='voice'?<>
 <div className="page-heading"><div><p className="eyebrow">KIRANA WORKSPACE</p><h1>Shop counter</h1><p>Your voice-first credit ledger.</p></div><span className="sample-label">Sample data</span></div>
 <section className="voice pane hero" aria-labelledby="voice-title">
  <div className="hero-top"><span className="connection-label"><span className={'connection-dot '+(connected?'online':'')}/>{connected?'Gemini Live connected':ui.phase==='connecting'?'Connecting…':health?.cloud_configured?'Voice not connected':'Voice not connected'}</span>{connected&&<button className="text-button" disabled={inTurn} onClick={connect}>Disconnect</button>}</div>
  <h2 id="voice-title">How can I help you today?</h2>
  <p className="hero-subtitle">Record udhaari, check balances and prepare reminders by speaking.</p>
  <div className="voice-actions">
   <div className={'mic-halo '+ui.phase}><button className="mic-button" aria-label={primaryText} onClick={action} disabled={ui.phase==='thinking'||(!ui.remaining&&ui.phase==='ready')}><Mic stop={ui.phase==='listening'}/></button></div>
   <p className="mic-label">{ui.phase==='ready'&&!ui.remaining?'Session limit reached':primaryText}</p>
   <p role="status" className="voice-status">{idle?'Microphone off · Hindi or Hinglish':ui.notice}</p>
  </div>
  {health&&!health.cloud_configured&&<p className="config-note">Google Cloud is not configured. Connect credentials to enable live voice.</p>}
  {ui.issue&&<p className="entry-issue" role="status">{ui.issue}</p>}
 </section>
 <div className="counter-grid">
 <div className="voice-column">
 <section className="pane conversation" aria-labelledby="conversation-title" aria-live="polite">
  <div className="section-heading"><div><p className="eyebrow">LIVE SESSION</p><h2 id="conversation-title">Conversation</h2></div><span className="subtle-label">{connected?ui.remaining+' turns left':'Microphone off'}</span></div>
  {!ui.turns.length&&!ui.input&&!ui.output?<div className="empty-conversation"><span className="empty-icon"><Mic/></span><p>Your conversation will appear here.</p><small>Start with a customer’s name or ask about their outstanding balance.</small></div>:<div className="transcript">
   {[...ui.turns,{input:ui.input,output:ui.output}].map((turn,i)=><div className="turn" key={i}>{turn.input&&<div className="chat-line user-line"><span>You</span><p>{turn.input}</p></div>}{turn.output&&<div className="chat-line assistant-line"><span>Merchant AI</span><p>{turn.output}</p></div>}</div>)}
  </div>}
  {ui.phase==='thinking'&&<p className="working-note" role="status">Checking your request…</p>}
 </section>
 <details className="fold demo-guide" open={!d&&!ui.receipt?true:undefined}><summary>Suggested commands</summary><ol>
  <li>“Rahul Sharma ke naam do kilo cheeni aur do litre tel udhaar likho.”</li>
  <li>“Nahi, cheeni teen kilo kar do.”</li>
  <li>“Rahul Sharma ka balance kitna hai?”</li>
 </ol><p className="muted">Speak these examples; review the draft before approving.</p></details>
 </div>
 <section className="pane review" aria-labelledby="review-title" aria-live="polite">
  <div className="draft-head"><div><p className="eyebrow">VERIFY BEFORE SAVING</p><h2 id="review-title">{d?.kind==='reminder'?'Review reminder':'Udhaari slip'}</h2>{d&&<p>{d.customer}</p>}</div>
  <span className={'slip-label '+(d&&!ui.held?'pending':'')}>{d?(ui.held?'Needs clarification':'Not saved'):ui.receipt?.status==='posted'?'Saved':'No draft'}</span></div>
  {d?.kind==='sale'?<>
   <table className="slip-lines"><thead><tr><th scope="col">Item</th><th scope="col">Quantity</th><th scope="col">Amount</th></tr></thead>
    <tbody>{d.lines?.map(line=><tr key={line.sku}><th scope="row">{line.product}<small>{line.unit_price} / {line.unit}</small></th><td>{line.quantity} {line.unit}</td><td>{line.amount}</td></tr>)}</tbody>
    <tfoot><tr><th scope="row" colSpan={2}>Total</th><td>{d.amount}</td></tr></tfoot>
   </table>
   <dl className="balance"><div><dt>Current balance</dt><dd>{d.previous_balance}</dd></div><div><dt>After approval</dt><dd>{d.new_balance}</dd></div></dl>
  </>:d?<><p className="message-preview">{d.message}</p><p className="muted">No message will be sent.</p></>:ui.receipt?.status==='posted'?
   <div className="saved-slip" role="status"><strong>{ui.receipt.receipt}</strong><p>{ui.receipt.customer} · {ui.receipt.amount}</p><p>New balance: <b>{ui.receipt.balance}</b></p></div>:
   <div className="empty-slip"><p>Say the customer’s name and what they’re taking on credit.</p><p>Items appear here before anything is saved.</p></div>}
  {d&&<div className="review-buttons"><button className="primary" disabled={ui.phase!=='ready'||ui.held} onClick={approve}>{d.kind==='sale'?'Confirm & save':'Approve test reminder'}</button><button className="secondary" disabled={ui.phase!=='ready'} onClick={discard}>Discard</button></div>}
  {ui.receipt&&ui.receipt.status!=='posted'&&ui.receipt.status!=='busy'&&<p className="receipt" role="status">{ui.receipt.message}</p>}
 </section>
 </div>
 <details className="fold activity-panel"><summary>Session activity &amp; diagnostics</summary>
  {ui.events.length?<ul className="events">{ui.events.map(e=><li key={e.id}><b>{e.title}</b><span>{e.detail}</span></li>)}</ul>:<p className="muted">No actions in this session yet.</p>}
  <dl className="stats"><div><dt>Voice model</dt><dd>{health?.model??'Not available'}</dd></div><div><dt>Ledger</dt><dd>{health?.database_configured?'PostgreSQL':'Sample lookups only'}</dd></div><div><dt>First audio after end of turn</dt><dd>{ui.latency===null?'Not measured':ui.latency.toLocaleString()+' ms'}</dd></div></dl>
  {ui.usage!=null&&<details className="usage"><summary>Token usage</summary><pre>{JSON.stringify(ui.usage,null,2)}</pre></details>}
 </details>
 </>:<><div className="page-heading"><div><h1>{tab==='customers'?'Customers':'Stock'}</h1><p>{tab==='customers'?'Find customers by name, phone or email.':'Manage catalogue prices and available stock.'}</p></div><span className="sample-label">Sample data</span></div><Records key={tab} kind={tab} enabled={!!health?.database_configured}/></>}
 </main>
 </>;
}
createRoot(document.getElementById('root')!).render(<App/>);
