import {createRoot} from 'react-dom/client';
import {useEffect,useRef,useState} from 'react';
import {useVoice,type Desk} from './voice';
import {Records} from './Records';
import './style.css';

type Health={cloud_configured:boolean;database_configured:boolean;model:string};
type Tab='voice'|'customers'|'stock'|'history';
const tabs=[['voice','Assistant'],['customers','Customers'],['stock','Stock'],['history','History']] as const;
const greetings=['Namaste!','नमस्ते!','Bolo, kya likhna hai?'];
const examples=['Rahul Sharma ka balance kitna hai?','Rahul Sharma ke naam do kilo cheeni aur do litre tel udhaar likho.','Rahul Sharma ke liye payment reminder banao.'];
function Icon({name,size=20}:{name:Tab|'wave'|'plus'|'arrow'|'stop'|'check'|'close'|'panel';size?:number}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 {name==='voice'?<><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-3 0h6"/></>:name==='customers'?<><circle cx="10" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M17 5a3 3 0 0 1 0 6m2 3a4 4 0 0 1 2 4v2"/></>:name==='stock'?<><path d="m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10M7.5 5l9 4"/></>:name==='history'?<><path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7M12 7v5l3 2"/></>:name==='wave'?<path d="M3 10v4M7 6v12M12 3v18M17 7v10M21 10v4"/>:name==='plus'?<path d="M12 5v14M5 12h14"/>:name==='arrow'?<path d="M5 12h14m-6-6 6 6-6 6"/>:name==='stop'?<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>:name==='check'?<path d="m5 12 4 4L19 6"/>:name==='panel'?<><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></>:<path d="m6 6 12 12M18 6 6 18"/>}
 </svg>;
}
function VoiceGlyph({phase,level}:{phase:Desk['phase'];level:number}){
 if(phase==='listening')return <span className="voice-wave" aria-hidden="true">{[.43,.75,1,.68,.42].map((weight,i)=><span key={i} style={{height:4+weight*(8+24*level)}}/>)}</span>;
 if(phase==='thinking'||phase==='connecting')return <span className="voice-wait" aria-hidden="true"><i/><i/><i/></span>;
 return <Icon name="voice" size={30}/>;
}
function Brand(){return <div className="brand"><span className="brand-mark"><Icon name="wave" size={21}/></span><span className="brand-copy">Merchant AI<small>Kirana Ledger</small></span></div>}
function Transcript({ui}:{ui:Desk}){
 const scroll=useRef<HTMLDivElement>(null);
 const turns=[...ui.turns,{input:ui.input,output:ui.output}].filter(t=>t.input||t.output);
 useEffect(()=>{const el=scroll.current;if(el)el.scrollTop=el.scrollHeight;},[ui.input,ui.output,ui.turns]);
 return <div className="transcript" ref={scroll} aria-live="polite">
 {turns.map((t,i)=><div className="turn" key={i}>{t.input&&<div className="chat-line user-line"><span>You</span><p>{t.input}</p></div>}{t.output&&<div className="chat-line assistant-line"><span>Merchant AI</span><p>{t.output}</p></div>}</div>)}
 {ui.receipt?.status==='posted'&&<div className="saved-slip" role="status"><span className="saved-mark"><Icon name="check"/></span><div><strong>Slip saved</strong><p>{ui.receipt.customer} · {ui.receipt.amount}</p><p>New balance: <b>{ui.receipt.balance}</b></p></div></div>}
 {ui.receipt&&ui.receipt.status!=='posted'&&ui.receipt.status!=='busy'&&<p className="receipt" role="status">{ui.receipt.message}</p>}
 </div>;
}
function SlipPanel({ui,approve,discard,correct}:{ui:Desk;approve:()=>void;discard:()=>void;correct:()=>void}){
 const d=ui.draft;if(!d)return null;
 const ready=ui.phase==='ready';
 return <section className={'pane review '+(!ready?'review-busy':'')} aria-labelledby="review-title">
 <div className="sheet-handle" aria-hidden="true"/>
 <div className="draft-head"><div><p className="eyebrow">Verify before saving</p><h2 id="review-title">{d.kind==='sale'?'Udhaari slip':'Payment reminder (demo)'}</h2><p>{d.customer}</p></div><button type="button" className="icon-btn" aria-label="Cancel draft" disabled={!ready} onClick={discard}><Icon name="close"/></button></div>
 <p className="draft-state">{ui.held?'Needs clarification — resolve before approving.':'Not saved · Review the details.'}</p>
 {d.kind==='sale'?<>
 <table className="slip-lines"><thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Amount</th></tr></thead><tbody>{d.lines?.map(line=><tr key={line.sku}><th scope="row">{line.product}<small>{line.unit_price} / {line.unit}</small></th><td>{line.quantity} {line.unit}</td><td>{line.amount}</td></tr>)}</tbody><tfoot><tr><th scope="row" colSpan={2}>Total</th><td>{d.amount}</td></tr></tfoot></table>
 <dl className="balance"><div><dt>Pehle baaki</dt><dd>{d.previous_balance}</dd></div><div><dt>Ab baaki</dt><dd>{d.new_balance}</dd></div></dl>
 </>:<><p className="message-preview">{d.message}</p><p className="muted">Demo only. No message will be sent.</p></>}
 <button type="button" className="correct-button" disabled={!ready||ui.remaining===0} onClick={correct}><Icon name="voice" size={17}/> Correct by voice</button>
 <div className="review-buttons"><button className="primary" disabled={!ready||ui.held} onClick={approve}>{d.kind==='sale'?'Approve & save':'Approve demo reminder'}</button><button className="secondary" disabled={!ready} onClick={discard}>Cancel</button></div>
 </section>;
}
function App(){
 const {ui,connect,speak,approve,discard,reset,toggleMic}=useVoice();
 const [health,setHealth]=useState<Health>();
 const [tab,setTab]=useState<Tab>('voice');
 const [collapsed,setCollapsed]=useState(false);
 const [greeting,setGreeting]=useState(0);
 const [example,setExample]=useState('');
 useEffect(()=>{fetch('/health').then(r=>r.ok?r.json():Promise.reject()).then(setHealth).catch(()=>{});},[]);
 const inTurn=ui.phase==='listening'||ui.phase==='thinking';
 const connected=!!ui.model&&ui.phase!=='offline'&&ui.phase!=='connecting';
 const hasConversation=!!(ui.turns.length||ui.input||ui.output||ui.receipt);
 const primaryText={offline:'Tap to speak',connecting:'Cancel connection',ready:ui.remaining?'Tap to speak':'End session',listening:'Finish speaking',thinking:'Checking…'}[ui.phase];
 const action=toggleMic;
 const canStart=!inTurn&&ui.phase!=='connecting';
 useEffect(()=>{if(hasConversation||inTurn)return;const id=window.setInterval(()=>setGreeting(n=>(n+1)%greetings.length),9000);return()=>window.clearInterval(id);},[hasConversation,inTurn]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(tab!=='voice'||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.defaultPrevented)return;
   if(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,button,a,summary,[contenteditable="true"]'))return;
   if(e.code==='Space'&&ui.phase!=='thinking'){e.preventDefault();void action();}
   if(e.key==='Escape'&&ui.draft&&ui.phase==='ready'){e.preventDefault();discard();}
   if(e.key==='Enter'&&ui.draft&&ui.phase==='ready'&&!ui.held){e.preventDefault();approve();}
  };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[tab,ui.phase,ui.draft,ui.held,action,approve,discard]);
 function newChat(){if(!canStart)return;if(ui.draft&&!window.confirm('Discard the unsaved draft and start a new chat?'))return;reset();setExample('');setTab('voice');}
 function pickExample(text:string){setExample(text);if(ui.phase==='offline'||ui.phase==='ready'&&ui.remaining>0)void toggleMic();}
 const date=new Intl.DateTimeFormat('en-IN',{weekday:'long',month:'short',day:'numeric'}).format(new Date());
 const status=ui.phase==='offline'?'Not connected':ui.phase==='connecting'?'Connecting':ui.phase==='listening'?'Listening':ui.phase==='thinking'?'Working':'Ready';
 const debug=new URLSearchParams(location.search).has('debug');
 return <div className={'app-shell '+(collapsed?'sidebar-collapsed':'')}>
 <header className="top"><div className="bar">
 <div className="brand-row"><Brand/><button className="icon-btn sidebar-toggle" type="button" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>setCollapsed(v=>!v)}><Icon name="panel" size={17}/></button></div>
 <span className="workspace-caption">Workspace</span>
 <nav className="nav" aria-label="Workspace">{tabs.map(([key,label])=><button key={key} title={label} aria-label={label} aria-current={tab===key?'page':undefined} disabled={inTurn&&key!==tab} onClick={()=>setTab(key)}><Icon name={key}/><span>{label}</span></button>)}</nav>
 <div className="sidebar-foot"><div className="profile-avatar">K</div><span>Kirana shop<small>Sample workspace</small></span></div>
 </div></header>
 <header className="mobile-header"><Brand/><div className="mobile-header-actions"><span className={'connection-dot '+(connected?'online':'')} title={status} aria-label={status}/><button type="button" className="icon-btn" aria-label="Session history" disabled={inTurn} onClick={()=>setTab('history')}><Icon name="history"/></button></div></header>
 <main className={tab==='voice'?'assistant-main':'records-main'}>
 {tab==='voice'?<>
 <div className="page-heading workspace-heading"><div><p className="eyebrow">Kirana workspace</p><h1>Business assistant</h1></div><div className="header-actions"><span className="connection-label"><span className={'connection-dot '+(connected?'online':'')}/>{status}</span><button type="button" className="secondary new-chat-mobile" onClick={newChat} disabled={!canStart}><Icon name="plus" size={17}/> New chat</button></div></div>
 <div className="workspace-grid">
 <section className="pane conversation" aria-labelledby="conversation-title">
 <div className="section-heading"><div><h2 id="conversation-title">Conversation</h2><p className="muted">Manage your khata through natural conversation.</p></div><button className="secondary new-chat-desktop" onClick={newChat} disabled={!canStart}><Icon name="plus" size={15}/> New chat</button></div>
 {!hasConversation?<div className="empty-conversation"><span className="empty-icon"><Icon name="wave" size={25}/></span><h3>What can I help you with?</h3><p>Check a customer’s balance, record an udhaari sale or prepare a payment reminder by voice.</p></div>:<Transcript ui={ui}/>}
 {ui.phase==='thinking'&&<p className="working-note" role="status">Checking your request…</p>}
 <div className="suggestion-block"><p className="eyebrow">Suggested commands</p>{examples.map(text=><button type="button" className="suggestion" key={text} disabled={!canStart||ui.phase==='ready'&&ui.remaining===0} onClick={()=>pickExample(text)}><span>{text}</span><Icon name="arrow" size={16}/></button>)}</div>
 </section>
 <aside className="pane context-panel" aria-label="Voice and business context">
 <section className="voice hero" aria-labelledby="voice-title">
 <p className="home-meta">{date} · Kirana ledger</p>
 <h2 id="voice-title" key={ui.phase==='listening'||ui.phase==='thinking'||ui.phase==='connecting'?ui.phase:greeting}>{ui.phase==='listening'?'Listening…':ui.phase==='thinking'?'Checking your request…':ui.phase==='connecting'?'Connecting…':greetings[greeting]}</h2>
 <p className="hero-subtitle">{ui.phase==='listening'?'Speak naturally. Tap again to finish.':ui.phase==='thinking'?'Checking the details.':ui.phase==='connecting'?'Getting your assistant ready.':'Your shop. Your language.'}</p>
 <div className="voice-actions"><div className={'mic-halo '+ui.phase}><button className="mic-button" aria-label={primaryText} onClick={action} disabled={ui.phase==='thinking'}><VoiceGlyph phase={ui.phase} level={ui.level}/></button></div><p className="mic-label">{primaryText}</p><p className="voice-status" role="status">{ui.phase==='offline'&&ui.notice==='Connect when you’re ready. Your microphone starts off.'?'Hindi · Hinglish · Auto-stop after a pause':ui.notice}</p></div>
 {(ui.phase==='listening'||ui.phase==='thinking')&&<div className="mic-transcript" aria-live="polite">{ui.input?<p>{ui.input}</p>:<small>{ui.phase==='listening'?'Your words will appear here as they are transcribed.':'Waiting for your transcript…'}</small>}</div>}
 {example&&<p className="practice-cue">Try saying: <strong>{example}</strong></p>}
 {health&&!health.cloud_configured&&<p className="config-note">Live voice is unavailable until cloud credentials are configured.</p>}
 {ui.issue&&<p className="entry-issue" role="status">{ui.issue}</p>}
 {connected&&<button className="text-button disconnect" disabled={inTurn} onClick={()=>void connect()}>Disconnect</button>}
 </section>
 {ui.draft&&<SlipPanel ui={ui} approve={approve} discard={discard} correct={()=>{setExample('Say which item or quantity to change.');void speak();}}/>}
 {(ui.events.length>0||inTurn)&&<section className="execution" aria-label="Business context and progress"><div className="execution-heading"><h2>Execution progress</h2><span>{status}</span></div><ul className="events">{ui.events.filter(e=>e.title!=='Gemini Live connected').map(e=><li key={e.id}><span className={'event-mark '+e.tone}>{e.tone==='good'?<Icon name="check" size={12}/>:e.tone==='warn'?'!':'·'}</span><div><b>{e.title}</b><small>{e.detail}</small></div></li>)}</ul>{inTurn&&<p className="muted">Working on your request…</p>}</section>}
 </aside>
 </div>
 <div className="voice-composer"><div><span>Speak a business request…</span><small>Voice input · <kbd>Space</kbd> to speak</small></div><button className="primary" onClick={action} disabled={ui.phase==='thinking'} aria-label={primaryText}><VoiceGlyph phase={ui.phase} level={ui.level}/></button></div>
 {debug&&<details className="fold activity-panel"><summary>Session diagnostics</summary><dl className="stats"><div><dt>Voice model</dt><dd>{health?.model??'Not available'}</dd></div><div><dt>Ledger</dt><dd>{health?.database_configured?'PostgreSQL':'Sample lookups only'}</dd></div><div><dt>First audio after end of turn</dt><dd>{ui.latency===null?'Not measured':ui.latency.toLocaleString()+' ms'}</dd></div></dl>{ui.usage!=null&&<pre>{JSON.stringify(ui.usage,null,2)}</pre>}</details>}
 </>:tab==='history'?<><div className="page-heading"><div><p className="eyebrow">Kirana workspace</p><h1>History</h1><p>Current conversation only.</p></div><button className="secondary" onClick={()=>setTab('voice')}>Back to assistant</button></div><section className="pane history-pane">{hasConversation?<Transcript ui={ui}/>:<div className="empty-conversation"><Icon name="history" size={28}/><h3>No conversation yet</h3><p>Voice requests and responses will appear here.</p></div>}</section></>:<><div className="page-heading"><div><p className="eyebrow">Kirana workspace</p><h1>{tab==='customers'?'Customers':'Stock'}</h1><p>{tab==='customers'?'Find customers by name, phone or email.':'Manage catalogue prices and available stock.'}</p></div><span className="sample-label">Sample data</span></div><Records key={tab} kind={tab} enabled={!!health?.database_configured}/></>}
 </main>
 <nav className="bottom-nav" aria-label="Mobile navigation">{tabs.slice(0,3).map(([key,label])=><button key={key} aria-current={tab===key?'page':undefined} disabled={inTurn&&key!==tab} onClick={()=>setTab(key)}><Icon name={key}/><span>{label}</span></button>)}</nav>
 </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
