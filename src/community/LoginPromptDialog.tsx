import { useEffect, useRef, useState } from 'react'
import { accountHref } from './member-access'
import { useCommunity } from './context'
import { Icon } from '../components/Icon'
import { countSignInPrompt } from './usage'
import type { SignInPromptOutcome } from './usage-contract'
/** The sign-in prompt. Without `action` it is the firmware build gate, which `onSkip` lets a guest pass; with one ("Sign in to bookmark modules") it explains what a free account unlocks. `onAccount`: Sign in or Create account was followed, after `onClose`. */
export function LoginPromptDialog({next,onClose,action,onSkip,onAccount,message,onAnswer}:{next:string;onClose:()=>void;action?:string;onSkip?:()=>void;onAccount?:()=>void;message?:string;onAnswer?:(outcome:'shown'|'sign-in'|'create-account'|'closed')=>void}) {
  const dialog=useRef<HTMLDialogElement>(null),signIn=useRef<HTMLAnchorElement>(null)
  const [skipWait,setSkipWait]=useState(5),hasSkip=!!onSkip,kind=hasSkip?'gate':'other'
  // eslint-disable-next-line react-hooks/exhaustive-deps -- counted once, when the prompt opens
  useEffect(()=>{countSignInPrompt(`${kind}-shown`);onAnswer?.('shown')},[kind])
  const answer=(outcome:'sign-in'|'create-account'|'skipped'|'closed',then:()=>void)=>()=>{countSignInPrompt(`${kind}-${outcome}` as SignInPromptOutcome);if(outcome!=='skipped')onAnswer?.(outcome);then()}
  useEffect(()=>{const element=dialog.current,previousFocus=document.activeElement;element?.showModal();signIn.current?.focus();return()=>{element?.close();if(previousFocus instanceof HTMLElement)previousFocus.focus()}},[])
  useEffect(()=>{
    if(!hasSkip||!skipWait)return
    const timer=window.setTimeout(()=>setSkipWait(skipWait-1),1000)
    return()=>window.clearTimeout(timer)
  },[hasSkip,skipWait])
  // One sentence on what an account gives, the return promise, then the choice, Sign in first in the markup (a test reads the first link); the pledge signs off.
  return <dialog ref={dialog} className="app-dialog login-prompt-dialog" aria-labelledby="login-prompt-title" aria-describedby="login-prompt-message login-prompt-privacy login-prompt-notice" onCancel={event=>{event.preventDefault();answer('closed',onClose)()}} onKeyDown={event=>event.stopPropagation()}>
    <header className="login-prompt-header">
      <h2 id="login-prompt-title">{action??'Sign in to build firmware'}</h2>
      <button type="button" className="icon-button" aria-label="Cancel" onClick={answer('closed',onClose)}><Icon name="close" size={18}/></button>
    </header>
    <p id="login-prompt-message">{message??(action?'A free account lets you bookmark modules, join discussions, follow module updates and build firmware.':'An account lets you report bugs, give feedback, follow module updates and join the forum.')}</p>
    <p id="login-prompt-privacy">{action?'You come back to this page after signing in.':'Your configuration will be waiting when you return. Your firmware stays on this device.'}</p>
    <div className="dialog-actions">
      <a ref={signIn} className="button button-primary" href={accountHref('login',next)} onClick={answer('sign-in',()=>{onClose();onAccount?.()})}>Sign in</a>
      <a className="button button-quiet" href={accountHref('register',next)} onClick={answer('create-account',()=>{onClose();onAccount?.()})}>Create account</a>
    </div>
    {onSkip&&<button type="button" className="text-button login-prompt-skip" disabled={skipWait>0} onClick={answer('skipped',onSkip)}>{skipWait?`Skip for now (${skipWait}s)`:'Skip for now'}</button>}
    <p id="login-prompt-notice" className="login-prompt-notice">Modwerk will always stay free and open source &lt;3</p>
  </dialog>
}
/** Lets a visitor press a member-only control: `prompt` opens the dialog instead of the action, and `next` (or a per-action
 * override) brings them back. `gate` wraps a handler so verified members run it; signed-in members without a verified
 * email go to their account page, where the verification lives. */
export function useLoginPrompt(next:string|(()=>string)) {
  const {session}=useCommunity(),[action,setAction]=useState<string|null>(null),[target,setTarget]=useState('forum')
  function prompt(action:string,override?:string){
    if(session.user)window.location.assign('#account')
    else{setTarget(override??(typeof next==='function'?next():next));setAction(action)}
  }
  const gate=(action:string,run:()=>void,override?:string)=>()=>{if(session.user?.verified)run();else prompt(action,override)}
  return {dialog:action?<LoginPromptDialog action={action} next={target} onClose={()=>setAction(null)}/>:null,gate,prompt}
}
