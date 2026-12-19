import { BackLink } from '../components/BackLink'
import { ForumAvatar } from './ForumIdentity'
import { NewsPreferences } from './NewsPreferences'
import { DiagnosticsMailUnsubscribe, NotificationPreferences, Unsubscribe } from './NotificationPreferences'
import { AccountDiagnostics } from './AccountDiagnostics'
import { AccountRemovalRequest } from './AccountRequests'
import { useEffect, useState } from 'react'
import { PrivateIssueDetail } from './PrivateIssueDetail'
import { AccountExport } from './AccountExport'
import { COMMUNITY_RULES_VERSION } from '../legal/policy'
import { AccountInbox } from './AccountInbox'
import { AccountSettings } from './AccountSettings'
import { SocialAppReturn, SocialReturn } from './SocialReturn'
import { startSocial, type SocialProvider } from './social-login'
import { SocialButton } from './SocialButton'
import { accountHref, rememberNext, safeNext, takeNext, welcomeHref } from './member-access'
import { api, post } from './api'
import { useCommunity } from './context'
import { SUPPORT_MAILTO } from '../support'
import { DeveloperVerification } from './DeveloperVerification'
import { profileHref } from '../routing'
import { GetStarted } from './GetStarted'
import { OctatrackDiagnosticsSettings } from '../components/OctatrackDiagnostics'
import { leaveBetaQuestion } from './beta-access'
type DeviceSession = { id:string; current:boolean; expires:number }
function AccountContent({route}:{route:string}) {
  const {session,refresh,loading}=useCommunity(), [busy,setBusy]=useState(false), [error,setError]=useState(route.startsWith('account/sso-error')?(new URLSearchParams(route.split('?')[1]).get('reason')==='exists'?'An account with this email address already exists. Sign in with the method you used to create it (your email and password, or the social provider you first used).':'Social sign-in was not completed. Use your original sign-in method, or create an account if you are new.'):''), [message,setMessage]=useState(''), [devices,setDevices]=useState<DeviceSession[]|null>(null)
  const [path,query='']=route.split('?'),params=new URLSearchParams(query),next=path==='account/diagnostics'?path:safeNext(params.get('next'))
  const [,action='login',linkToken='']=path.split('/'), mode=['login','register','resend','forgot','verify','reset'].includes(action)?action:'login'
  const linkAction=['verify','reset','forgot','resend'].includes(mode)||params.get('reauth')==='1',member=!!session.user?.verified&&!linkAction
  const accessUntil = session.user?.diagnosticsUntil
  const accountSections = [
    { id: 'profile', label: 'Profile', href: '#account' },
    { id: 'activity', label: 'Activity', href: '#account/activity' },
    { id: 'notifications', label: 'Emails', href: '#account/notifications' },
    { id: 'security', label: 'Security & data', href: '#account/security' },
    { id: 'developer', label: 'Developer', href: '#account/developer' },
    ...(accessUntil ? [{ id: 'diagnostics', label: 'Diagnostics', href: '#account/diagnostics' }] : []),
  ]
  const section=action==='diagnostics'?'diagnostics':action==='report'?'activity':accountSections.find(item=>item.id===action)?.id??'profile'
  const emailAvailable=session.emailAvailable??session.registrationAvailable
  const socialProviders=session.ssoProviders??[]
  const [lastLink,setLastLink]=useState(linkToken)
  // A fresh emailed link starts a fresh form; stripping a consumed token keeps
  // the successful confirmation visible without retaining the sensitive URL.
  if(linkAction&&linkToken&&linkToken!==lastLink){setLastLink(linkToken);setMessage('');setError('')}
  useEffect(()=>{let cancelled=false;if(member&&section==='security')void api<DeviceSession[]>('/auth/sessions').then(value=>{if(!cancelled)setDevices(value)}).catch(error=>{if(!cancelled)setError(error.message)});return()=>{cancelled=true}},[member,section])
  async function submit(form:HTMLFormElement) {
    setBusy(true);setError('');setMessage('')
    try {
      const fields=Object.fromEntries(new FormData(form))
      const result=await post<{message?:string}>('/auth/'+mode,{...fields,...(mode==='register'?{newsletter:fields.newsletter==='on',rulesVersion:fields.rulesAccepted==='on'?COMMUNITY_RULES_VERSION:''}:{}),...(['verify','reset'].includes(mode)?{token:linkToken}:{})})
      form.reset();await refresh()
      if(mode==='register')rememberNext(next)
      if(mode==='login')window.location.assign('#'+(params.get('reauth')==='1'?'account':next))
      else if(mode==='verify'){
        // Verification signed the member in: drop the one-use token from the address bar, then open the forum or where registration started.
        history.replaceState(null,'','#account/verify')
        window.location.assign(welcomeHref(takeNext(params.get('next'))))
      }
      else setMessage(result.message??'Saved.')
      if(mode==='reset')history.replaceState(null,'','#account/reset')
    } catch(error){setError(error instanceof Error?error.message:'Unable to complete this request.')} finally{setBusy(false)}
  }
  async function social(provider:SocialProvider) {
    setBusy(true);setError('')
    try{if(await startSocial(provider,params.get('reauth')==='1'?'account':next)==='browser')setMessage('Finish signing in in your browser. Modwerk comes back here by itself when you are done.')}catch(error){setError(error instanceof Error?error.message:'Unable to start sign-in.')}finally{setBusy(false)}
  }
  async function endSessions(all:boolean){setBusy(true);setError('');try{if(all){await api('/auth/sessions',{method:'DELETE'});setDevices(await api<DeviceSession[]>('/auth/sessions'));setMessage('Other sessions signed out.')}else{await post('/auth/logout',{});await refresh();window.location.assign('#account/login')}}catch(error){setError(error instanceof Error?error.message:'Unable to sign out.')}finally{setBusy(false)}}
  // A tester can leave on their own; only an administrator can let them back in.
  async function leaveBeta(){if(!window.confirm(leaveBetaQuestion()))return;setBusy(true);setError('');setMessage('');try{await post('/auth/beta-leave',{});await refresh()}catch(error){setError(error instanceof Error?error.message:'Couldn’t leave the beta. Please try again.')}finally{setBusy(false)}}
  const titles:Record<string,string>={login:'Welcome back',register:'Join the community',resend:'Verify your email',forgot:'Forgot your password?',verify:'Confirm your email',reset:'Choose a new password'}
  const descriptions:Record<string,string>={login:'Join discussions, share configurations and follow your modules.',register:'Create your community profile. Your email stays private.',resend:'Request a new link to confirm your email address.',forgot:'Get a recovery link to reset your password.',verify:'Confirm the email address for your community account.',reset:'Set a new password for your community account.'}
  return <div className={'community-page account-page'+(linkAction?' account-page-recovery':member?' account-page-member':' account-page-auth')}><BackLink href="#forum">Community forum</BackLink><div className="page-heading"><div><h1>{member?'Your account':titles[mode]}</h1>{!member&&<p>{descriptions[mode]}</p>}</div></div>
    {member?<>
      <section className="configuration-section account-member" aria-labelledby="account-identity">
        <div className="account-identity"><ForumAvatar username={session.user!.username??session.user!.displayName} avatar={session.user!.avatar}/><div><h2 id="account-identity">{session.user!.displayName||session.user!.username}</h2>{session.user!.displayName&&session.user!.displayName!==session.user!.username&&<p>@{session.user!.username}</p>}</div></div>
        <div className="account-member-actions"><a className="text-button" href={profileHref(session.user!.username??'')}>Your public profile</a><a className="text-button" href="#forum?saved=1">Your bookmarks</a>{session.user!.betaTester&&<button className="text-button" disabled={busy} onClick={()=>void leaveBeta()}>Leave beta</button>}<button className="text-button" disabled={busy} onClick={()=>void endSessions(false)}>Sign out</button></div>
      </section>
      {section==='profile'&&<GetStarted/>}
      <nav className="account-navigation" aria-label="Account settings">{accountSections.map(item=><a key={item.id} href={item.href} aria-current={section===item.id?'page':undefined}>{item.label}</a>)}</nav>
      <div className={'account-workspace account-workspace-'+section}>
        {section==='profile'&&<AccountSettings key={'profile-'+session.user!.id}/>}
        {section==='activity'&&(action==='report'?<PrivateIssueDetail key={linkToken} id={linkToken} back="#account/activity"/>:<AccountInbox key={session.user!.id}/>)}
        {section==='notifications'&&<><NotificationPreferences key={'notifications-'+session.user!.id}/><NewsPreferences key={'news-'+session.user!.id}/></>}
        {section==='security'&&<>
          <section className="configuration-section account-sessions"><h2>Active sessions</h2><p className="service-note">Sign out other sessions while keeping this one connected.</p>
            {devices?<ul className="account-session-list">{[...devices].sort((a,b)=>Number(b.current)-Number(a.current)).map((device,index,list)=><li key={device.id}><span>{device.current?'This session':'Other session '+(index+(list[0].current?0:1))}{device.current&&<span className="pill">Current</span>}</span><small>Expires {new Date(device.expires*1000).toLocaleDateString()}</small></li>)}</ul>:!error&&<p role="status" className="service-note">Loading sessions…</p>}
            <button className="button button-quiet" disabled={busy||(devices?.length??0)<2} onClick={()=>void endSessions(true)}>Sign out other sessions</button>
            {message&&<p className="success-note" role="status">{message}</p>}{error&&<p className="file-error" role="alert">{error}</p>}
          </section>
          <OctatrackDiagnosticsSettings username={session.user!.username}/><AccountExport/><AccountRemovalRequest key={'removal-'+session.user!.id}/><AccountSettings key={'security-'+session.user!.id} section="security"/>
        </>}
        {section==='developer'&&<DeveloperVerification route={route}/>}
        {section==='diagnostics' && (accessUntil
          ? <AccountDiagnostics key={session.user!.id + '-' + accessUntil} memberId={session.user!.id} until={accessUntil}/>
          : <p className="service-note" role="status">This account has no active access to shared diagnostics.</p>)}
      </div>
      {section!=='security'&&<>{message&&<p className="success-note" role="status">{message}</p>}{error&&<p className="file-error" role="alert">{error}</p>}</>}
    </>:<div className="account-access-grid"><section className="configuration-section account-auth" aria-label="Community account">
      {!session.available?<p className="service-note" role="status">{loading?'Connecting to the community…':'Community services are unavailable. You can still use your local configurations.'}</p>:<>
      {session.user&&!session.user.username&&<p className="service-note">This browser holds a previous guest identity. Its private reports appear below until you sign in. Guest names do not reserve account usernames.</p>}
      {!(mode==='verify'||mode==='reset')&&<nav className="account-auth-tabs" aria-label="Account actions"><a aria-current={mode==='login'?'page':undefined} href={accountHref('login',next)}>Sign in</a><a aria-current={mode==='register'?'page':undefined} href={accountHref('register',next)}>Create account</a></nav>}
      {mode==='register'&&!session.registrationAvailable&&<p className="service-note" role="status">New registrations are temporarily closed. Existing accounts can still sign in.</p>}
      {!emailAvailable&&['forgot','resend'].includes(mode)&&<p className="service-note" role="status">Account email is not available yet. Please try again later.</p>}
      {(mode==='login'||mode==='register')&&socialProviders.length>0&&<>
        <div className="account-social-options">
          <div className="social-sign-in" role="group" aria-label="Social sign-in">
            {socialProviders.map(provider=><SocialButton key={provider} provider={provider} disabled={busy} onClick={()=>void social(provider)}/>)}
          </div>
          <p className="service-note">Continue to sign in or create an account. No username needed to get started.</p>
        </div>
        <p className="account-divider">{mode==='register'?'Or create an account with email':'Or use email'}</p>
      </>}
      {message&&mode==='reset'?<a className="button button-primary" href="#account/login">Continue to sign in</a>:<form className="community-form" onSubmit={event=>{event.preventDefault();void submit(event.currentTarget)}}>
        {mode==='register'&&<label>Public username<input name="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" autoComplete="username" spellCheck={false}/><small>3–24 letters, numbers or underscores.</small></label>}
        {mode!=='verify'&&mode!=='reset'&&<label>Email address<input type="email" name="email" required maxLength={254} autoComplete="email" placeholder="you@example.com"/></label>}
        {['register','login','verify','reset'].includes(mode)&&<label>{mode==='verify'?'Password you chose when registering':mode==='reset'?'New password':'Password'}<input type="password" name="password" required minLength={15} maxLength={128} autoComplete={mode==='register'||mode==='reset'?'new-password':'current-password'}/>{(mode==='register'||mode==='reset')&&<small>At least 15 characters. Try a few unrelated words.</small>}</label>}
        {mode==='register'&&<div className="account-consent"><p className="service-note">Use a verified email or social account to post, bookmark modules, report issues and follow module updates. Your username and posts are public; your email is private. Read the <a href="#privacy">privacy notice</a> and <a href="#impressum">Impressum</a>. We send a welcome email once you complete signup, as well as verification and recovery emails. Activity digests about replies, mentions, likes, bookmarks and your modules are on by default; turn them off in your account or with the link in every email. Usage counts are optional and off by default.</p><label className="risk-accept"><input name="rulesAccepted" type="checkbox" required/><span>I agree to the <a href="#community-rules">community rules</a>.</span></label><label className="risk-accept"><input name="newsletter" type="checkbox"/><span>Email me occasional Modwerk news and updates (optional).</span></label></div>}
        {mode==='verify'&&<p className="service-note">Only continue if you created this account. If you did not, you can ignore this message. Verifying signs you in on this device.</p>}
        <button className="button button-primary" disabled={busy||(mode==='register'&&(!session.registrationAvailable||!emailAvailable))||(['forgot','resend'].includes(mode)&&!emailAvailable)}>{busy?'Please wait…':mode==='login'?'Sign in':mode==='register'?'Create account':mode==='verify'?'Verify and sign in':mode==='reset'?'Save new password':'Send email'}</button>
      </form>}</>}
      {message&&<p className="success-note" role="status">{message}</p>}{error&&<p className="file-error" role="alert">{error}</p>}
      {session.available&&<nav className="account-recovery-links" aria-label="Account recovery">{mode!=='forgot'&&<a href="#account/forgot">Reset password</a>}{mode!=='resend'&&<a href="#account/resend">Resend verification</a>}</nav>}
    </section>
    {!linkAction&&<DeveloperVerification route={route}/>}
    </div>}
    {params.get('deleted')==='1'&&<p className="success-note" role="status">Your account has been deleted.</p>}
    {!member&&session.user&&!linkAction&&(action==='report'?<PrivateIssueDetail key={linkToken} id={linkToken}/>:<AccountInbox key={session.user.id}/>)}
    <footer className="account-help"><p>Need help with your account? <a href={SUPPORT_MAILTO}>Contact support ↗</a></p><p>Never send passwords, recovery links or firmware.</p></footer>
  </div>
}

export function AccountPage({route}:{route:string}) { return route==='account/sso-app'||route.startsWith('account/sso-app/')?<SocialAppReturn code={route.split('/')[2]??''}/>:route==='account/sso'||route.startsWith('account/sso/')?<SocialReturn code={route.split('/')[2]??''}/>:route.startsWith('account/unsubscribe/')?<Unsubscribe token={route.split('/')[2]??''}/>:route.startsWith('account/diagnostics-mail-off/')?<DiagnosticsMailUnsubscribe token={route.split('/')[2]??''}/>:<AccountContent route={route}/> }
