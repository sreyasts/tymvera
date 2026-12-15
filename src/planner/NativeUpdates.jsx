import Icon from "./Icon";
import React,{useEffect,useState} from 'react';
import {hasNativeHost,hasNativeWindows,nativeRequest} from './native';

function formatMegabytes(bytes){
 if(!Number.isFinite(bytes)||bytes<=0)return '';
 return `${(bytes/(1024*1024)).toFixed(1)} MB`;
}

export function useNativeUpdates(){
 const [status,setStatus]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){try{setStatus(await nativeRequest('updateStatus'));}catch(e){setError(e.message);}}
 useEffect(()=>{
  if(!hasNativeHost())return;
  let alive=true;
  nativeRequest('updateStatus').then(value=>{if(alive)setStatus(value);return nativeRequest('checkUpdates');}).then(value=>{if(alive){setStatus(value);setError('');}}).catch(e=>{if(alive)setError(e.message);});
  const check=()=>nativeRequest('checkUpdates').then(value=>{if(alive){setStatus(value);setError('');}}).catch(e=>{if(alive)setError(e.message);});
  const resume=()=>{refresh();check();};window.addEventListener('native-resume',resume);
  const timer=setInterval(()=>{if(document.visibilityState==='visible')check();},15*60*1000);
  return()=>{alive=false;clearInterval(timer);window.removeEventListener('native-resume',resume);};
 },[]);
 useEffect(()=>{
  if(!hasNativeHost()||!['downloading','verifying'].includes(status?.state))return;
  const timer=setInterval(refresh,500);return()=>clearInterval(timer);
 },[status?.state]);
 async function action(method){
  setBusy(true);setError('');
  try{const result=await nativeRequest(method,method==='checkUpdates'?{force:true}:{});if(result&&typeof result==='object')setStatus(result);else await refresh();}
  catch(e){setError(e.message);await refresh();}finally{setBusy(false);}
 }
 return {status,error,busy,action};
}
function UpdateButton({controller}){
 const {status,busy,action}=controller;if(!status?.available)return null;
 const working=['downloading','verifying'].includes(status.state);
 const install=['ready','permission'].includes(status.state);
 return <button className="primary compact" disabled={busy||working} onClick={()=>action(install?'installUpdate':'startUpdate')}>
  {busy?'Please wait…':status.state==='downloading'?`Downloading ${status.progress||0}%`:status.state==='verifying'?'Verifying…':status.state==='permission'?'Allow & install':status.state==='ready'?'Install update':'Update'}
 </button>;
}
function UpdateProgressBar({status}){
 if(!status||!['downloading','verifying'].includes(status.state))return null;
 const pct=status.state==='verifying'?100:Math.max(2,Math.min(100,Number(status.progress)||0));
 const doneLabel=formatMegabytes(status.bytesDownloaded);
 const totalLabel=formatMegabytes(status.totalBytes);
 const detail=status.state==='verifying'?'Verifying SHA-256 checksum and app signature…':totalLabel?`Downloading in app · ${doneLabel||'0.0 MB'} / ${totalLabel} (${status.progress||0}%)`:`Downloading in app · ${status.progress||0}%`;
 return <div aria-live="polite"><div className="completion-track" role="progressbar" aria-label="Update download progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{width:`${pct}%`}}/></div><p className="fine-print">{detail}</p></div>;
}
export function UpdateNotice({controller}){
 const {status,error}=controller;if(!hasNativeHost()||!status?.available)return null;
 return <aside className="update-notice" aria-label="App update"><div><strong>TYMVERA {status.version} is available</strong><p>{status.state==='permission'?'Allow installs from TYMVERA in Android settings, then tap Allow & install.':status.state==='ready'?'Verified and ready to install inside TYMVERA.':status.state==='downloading'||status.state==='verifying'?'Downloading and verifying directly inside TYMVERA. Your plan stays usable.':'Download and install inside the app while keeping your plan and progress.'}</p><UpdateProgressBar status={status}/>{(error||status.error)&&<p role="alert" className="error-text">{error||status.error}</p>}</div><UpdateButton controller={controller}/></aside>;
}
export default function NativeUpdates({controller}){
 if(!hasNativeHost())return null;
 const {status,error,busy,action}=controller;
 const platformNote=hasNativeWindows()
  ?'Updates download and verify SHA-256 directly inside TYMVERA, then launch the Windows installer. Your saved plan stays in place.'
  :'Updates download and verify SHA-256 and signing identity directly inside TYMVERA without opening a browser. Android asks you to confirm installation. Your saved plan stays in place.';
 return <section className="settings-section"><h2><Icon name="download" />App version</h2><p>{status?`TYMVERA ${status.installedVersion}`:'Checking app version…'}{status?.available?` · ${status.version} available`:''}</p><UpdateProgressBar status={status}/><div className="button-row"><button className="secondary" disabled={busy||['downloading','verifying'].includes(status?.state)} onClick={()=>action('checkUpdates')}>{busy?'Checking…':'Check for updates'}</button><UpdateButton controller={controller}/></div>{(error||status?.error)&&<p className="error-text" role="alert">{error||status?.error}</p>}<p className="fine-print">{platformNote}</p></section>;
}
