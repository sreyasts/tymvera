import React,{useEffect,useState} from 'react';
import {hasNativeAndroid,nativeRequest} from './native';

export function useNativeUpdates(){
 const [status,setStatus]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){try{setStatus(await nativeRequest('updateStatus'));}catch(e){setError(e.message);}}
 useEffect(()=>{
  if(!hasNativeAndroid())return;
  let alive=true;
  nativeRequest('updateStatus').then(value=>{if(alive)setStatus(value);return nativeRequest('checkUpdates');}).then(value=>{if(alive){setStatus(value);setError('');}}).catch(e=>{if(alive)setError(e.message);});
  const check=()=>nativeRequest('checkUpdates').then(value=>{if(alive){setStatus(value);setError('');}}).catch(e=>{if(alive)setError(e.message);});
  const resume=()=>{refresh();check();};window.addEventListener('native-resume',resume);
  const timer=setInterval(()=>{if(document.visibilityState==='visible')check();},15*60*1000);
  return()=>{alive=false;clearInterval(timer);window.removeEventListener('native-resume',resume);};
 },[]);
 async function action(method){
  setBusy(true);setError('');
  try{const result=await nativeRequest(method,method==='checkUpdates'?{force:true}:{});if(result&&typeof result==='object')setStatus(result);else await refresh();}
  catch(e){setError(e.message);await refresh();}finally{setBusy(false);}
 }
 return {status,error,busy,action};
}
function UpdateButton({controller}){
 const {status,busy,action}=controller;if(!status?.available)return null;
 return <button className="primary compact" disabled={busy} onClick={()=>action('startUpdate')}>
  {busy?'Opening…':'Download update'}
 </button>;
}
export function UpdateNotice({controller}){
 const {status,error}=controller;if(!hasNativeAndroid()||!status?.available)return null;
 return <aside className="update-notice" aria-label="App update"><div><strong>TYMVERA {status.version} is available</strong><p>Open the verified GitHub release in your browser to download and install the update. Your saved plan stays in place.</p>{(error||status.error)&&<p role="alert" className="error-text">{error||status.error}</p>}</div><UpdateButton controller={controller}/></aside>;
}
export default function NativeUpdates({controller}){
 if(!hasNativeAndroid())return null;
 const {status,error,busy,action}=controller;
 return <section className="settings-section"><h2>App version</h2><p>{status?`TYMVERA ${status.installedVersion}`:'Checking app version…'}{status?.available?` · ${status.version} available`:''}</p><div className="button-row"><button className="secondary" disabled={busy} onClick={()=>action('checkUpdates')}>{busy?'Checking…':'Check for updates'}</button><UpdateButton controller={controller}/></div>{(error||status?.error)&&<p className="error-text" role="alert">{error||status?.error}</p>}<p className="fine-print">Checks verified GitHub releases for newer versions and opens the release download in your browser. Your saved plan stays in place.</p></section>;
}
