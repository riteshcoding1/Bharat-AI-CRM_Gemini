import {useEffect,useRef,useState} from 'react';
export type SlipLine={sku:string;product:string;quantity:string;unit:'kg'|'L'|'pack';unit_price:string;amount:string};
export type Draft={draft_id:string;kind:'sale'|'reminder';customer:string;amount:string;message?:string;lines?:SlipLine[];previous_balance?:string;new_balance?:string};
type Msg=Partial<Draft>&{type:string;status?:string;text?:string;choices?:string[];balance_paise?:number;receipt?:string;balance?:string;ms?:number;remaining?:number;model?:string;data?:unknown};
type Phase='offline'|'connecting'|'ready'|'listening'|'thinking';
type Event={title:string;detail:string;tone:'neutral'|'good'|'warn';id:number};
type TranscriptTurn={input:string;output:string};
export type Desk={level:number;turns:TranscriptTurn[];phase:Phase;notice:string;model:string;input:string;output:string;draft:Draft|null;held:boolean;issue:string;receipt:Msg|null;latency:number|null;usage:unknown;remaining:number;events:Event[]};
const initial:Desk={level:0,turns:[],phase:'offline',notice:'Connect when you’re ready. Your microphone starts off.',model:'',input:'',output:'',draft:null,held:false,issue:'',receipt:null,latency:null,usage:null,remaining:8,events:[]};
export function rupees(paise:number){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(paise/100).replace(/\.00$/,'');}
export function useVoice(){
 const [ui,setUi]=useState<Desk>(initial);
 const ref=useRef<{ws?:WebSocket;ctx?:AudioContext;mic?:AudioWorkletNode;source?:MediaStreamAudioSourceNode;mute?:GainNode;stream?:MediaStream;timer?:number;recording:boolean;sendLock:boolean;autoStart:boolean;lastMeter:number;playHead:number;voices:Set<AudioBufferSourceNode>;eventId:number}>({recording:false,sendLock:false,autoStart:false,lastMeter:0,playHead:0,voices:new Set(),eventId:0});
 const h=ref.current;
 function patch(p:Partial<Desk>){setUi(s=>({...s,...p}));}
 function event(title:string,detail:string,tone:Event['tone']='neutral'){
  const id=++h.eventId;
  setUi(s=>({...s,events:[{title,detail,tone,id},...s.events].slice(0,8)}));
 }
 function send(x:object){if(h.ws?.readyState===WebSocket.OPEN)h.ws.send(JSON.stringify(x));}
 function stopPlayback(){for(const n of h.voices){try{n.stop();}catch{}}h.voices.clear();h.playHead=0;}
 function disconnect(message:string){
  const ws=h.ws;h.ws=undefined;if(ws&&ws.readyState<2)ws.close();
  window.clearTimeout(h.timer);stopPlayback();h.recording=false;h.sendLock=false;h.autoStart=false;
  h.stream?.getTracks().forEach(t=>t.stop());h.source?.disconnect();h.mic?.disconnect();h.mute?.disconnect();
  h.stream=h.source=h.mic=h.mute=undefined;
  if(h.ctx){void h.ctx.close().catch(()=>{});h.ctx=undefined;}
  patch({level:0,phase:'offline',notice:message,draft:null,held:false,issue:''});
 }
 useEffect(()=>()=>{const ws=h.ws;h.ws=undefined;ws?.close();h.stream?.getTracks().forEach(t=>t.stop());void h.ctx?.close().catch(()=>{});window.clearTimeout(h.timer);},[h]);
 function play(raw:ArrayBuffer){
  const c=h.ctx;if(!c||h.recording||!raw.byteLength||raw.byteLength%2)return;
  const pcm=new DataView(raw);const b=c.createBuffer(1,pcm.byteLength/2,24000);const a=b.getChannelData(0);
  for(let i=0;i<a.length;i++)a[i]=pcm.getInt16(i*2,true)/32768;
  const node=c.createBufferSource();node.buffer=b;node.connect(c.destination);
  const start=Math.max(c.currentTime+.022,h.playHead);
  node.start(start);h.playHead=start+b.duration;h.voices.add(node);node.onended=()=>h.voices.delete(node);
 }
 function handle(m:Msg){
  switch(m.type){
   case 'ready': patch({turns:[],input:'',output:'',receipt:null,events:[],latency:null,usage:null,phase:'ready',remaining:8,model:m.model??'',notice:'Ready. Press the microphone to start.'});event('Gemini Live connected',m.model??'Live voice session','good');if(h.autoStart){h.autoStart=false;void startRecording();}break;
   case 'clear':patch({draft:null,held:false,issue:''});break;
   case 'hold':patch({held:true});break;
   case 'input_transcription':setUi(s=>({...s,input:s.input+(m.text??'')}));break;
   case 'output_transcription':setUi(s=>({...s,output:s.output+(m.text??'')}));break;
   case 'draft':
    patch({draft:m as Draft,held:false,issue:'',notice:'Review the verified draft before approving.'});
    event(m.kind==='sale'?'Sale draft ready':'Reminder draft ready',m.customer+' · '+m.amount,'good');break;
   case 'lookup':
    if(m.status==='ambiguous'||m.status==='ambiguous_item')patch({issue:'Which one? '+(m.choices??[]).join(' / ')});
    else if(m.status!=='verified'&&m.status!=='item_verified'&&m.status!=='one_edit_per_turn')patch({issue:m.message??'Please clarify. Nothing was saved.'});
    if(m.status==='item_verified')event('Catalogue item verified','Package and price checked.','good');
    else if(m.status==='verified'&&m.balance_paise!=null)event('Balance verified',m.customer+' · '+rupees(m.balance_paise),'good');
    else if(m.status==='ambiguous'||m.status==='ambiguous_item')event('More than one match',(m.choices??[]).join(' / ')+' · Nothing saved','warn');
    else event(({not_found:'Customer not found',no_balance:'No outstanding balance',cancelled:'Draft cancelled',database_required:'Database not connected'} as Record<string,string>)[m.status??'']??'Needs clarification',m.message??'Nothing saved. Refine your request.','warn');
    break;
   case 'latency':patch({latency:m.ms??null});break;
   case 'usage':patch({usage:m.data});break;
   case 'interrupted':stopPlayback();break;
   case 'done':patch({phase:'ready',remaining:m.remaining??0,notice:m.remaining?'Ready for a correction or follow-up.':'Session limit reached. Reconnect to continue.'});break;
   case 'receipt':
    patch({receipt:m,...(m.status==='busy'?{}:{phase:'ready' as const,draft:null,held:false,issue:'',
      notice:m.status==='posted'?'Slip saved. Ready for your next sale.':'Ready for your next request.'})});
    event(m.status==='posted'?'Credit sale posted':m.status==='simulated'?'Test reminder logged':'Nothing changed',m.message??'',m.status==='posted'||m.status==='simulated'?'good':'warn');break;
   case 'error':disconnect(m.message??'Gemini disconnected.');break;
  }
 }
 async function connect(autoStart=false){
  if(h.ws||ui.phase==='connecting'){disconnect('Disconnected.');return;}
  if(!window.AudioContext||!navigator.mediaDevices?.getUserMedia){patch({notice:'Use HTTPS or localhost in a microphone-capable browser.'});return;}
  h.autoStart=autoStart;patch({level:0,phase:'connecting',notice:'Connecting to voice…'});
  try{
   const ctx=new AudioContext();h.ctx=ctx;await ctx.resume();if(h.ctx!==ctx)return;
   const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/voice');
   h.ws=ws;ws.binaryType='arraybuffer';
   ws.onmessage=e=>{if(h.ws!==ws)return;if(e.data instanceof ArrayBuffer)play(e.data);else handle(JSON.parse(e.data));};
   ws.onclose=()=>{if(h.ws===ws)disconnect('Session ended. Reconnect to continue.');};
   ws.onerror=()=>{if(h.ws===ws)disconnect('Could not connect to the voice service.');};
  }catch{disconnect('Could not initialize audio.');}
 }
 function finish(){
  if(!h.recording)return;
  h.recording=false;window.clearTimeout(h.timer);h.mic?.port.postMessage(false);
  h.stream?.getAudioTracks().forEach(t=>t.enabled=false);
  send({type:'stop'});patch({level:0,phase:'thinking',notice:'Checking your request…'});
 }
 async function speak(){
  if(h.recording){finish();return;}
  if(ui.phase!=='ready'||ui.remaining<=0)return;
  await startRecording();
 }
 async function startRecording(){
  const c=h.ctx,ws=h.ws;if(!c||!ws||ws.readyState!==WebSocket.OPEN||h.sendLock||h.recording)return;
  h.sendLock=true;
  try{
   patch({notice:'Waiting for microphone access…'});
   if(!h.mic){
    await c.audioWorklet.addModule('/mic.js');
    if(h.ws!==ws)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
    if(h.ws!==ws){stream.getTracks().forEach(t=>t.stop());return;}
    stream.getAudioTracks().forEach(t=>t.enabled=false);h.stream=stream;h.source=c.createMediaStreamSource(stream);
    h.mic=new AudioWorkletNode(c,'merchant-mic');h.mute=c.createGain();h.mute.gain.value=0;
    h.source.connect(h.mic).connect(h.mute).connect(c.destination);
    h.mic.port.onmessage=e=>{
     if(!h.recording||h.ws?.readyState!==WebSocket.OPEN)return;
     if(e.data==='pause'){finish();return;}
     if(e.data instanceof ArrayBuffer){
      // Inspect a copy-free view of the same PCM frames already sent to Gemini.
      // The waveform is a local visual meter; the WebSocket payload is unchanged.
      const now=performance.now();
      if(now-h.lastMeter>=80&&e.data.byteLength>=2&&e.data.byteLength%2===0){
       h.lastMeter=now;
       const samples=new Int16Array(e.data);let sum=0;
       for(const s of samples)sum+=(s/32768)**2;
       const level=Math.min(1,Math.sqrt(sum/samples.length)*5);
       setUi(s=>s.phase==='listening'?{...s,level}:s);
      }
     }
     h.ws.send(e.data);
    };
   }
   if(h.ws!==ws||ws.readyState!==WebSocket.OPEN)return;
   stopPlayback();h.lastMeter=0;setUi(s=>({...s,level:0,turns:s.input||s.output?[...s.turns,{input:s.input,output:s.output}].slice(-8):s.turns,phase:'listening',notice:'Listening. Pause when you’re done, or press again.',issue:'',receipt:null,input:'',output:'',latency:null,usage:null}));
   send({type:'start'});h.recording=true;
   h.stream?.getAudioTracks().forEach(t=>t.enabled=true);h.mic.port.postMessage(true);
   h.timer=window.setTimeout(finish,14000);
  }catch{if(h.ws===ws)patch({level:0,notice:'Microphone unavailable. Check browser permissions.'});}
  finally{if(h.ws===ws)h.sendLock=false;}
 }
 function approve(){if(ui.phase==='ready'&&ui.draft&&!ui.held){send({type:'approve',draft_id:ui.draft.draft_id});patch({phase:'thinking',notice:'Saving the approved draft…'});}}
 function discard(){if(ui.phase==='ready'&&ui.draft){send({type:'dismiss'});patch({draft:null,held:false,issue:''});event('Draft discarded','Nothing saved.');}}
 function toggleMic(){if(ui.phase==='offline')return connect(true);if(ui.phase==='listening'||(ui.phase==='ready'&&ui.remaining>0))return speak();if(ui.phase!=='thinking')return connect();}
 function reset(){disconnect('Connect when you’re ready. Your microphone starts off.');setUi({...initial});}
 return {ui,connect,speak,approve,discard,reset,toggleMic};
}
