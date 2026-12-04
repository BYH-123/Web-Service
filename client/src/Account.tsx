import { useEffect, useRef, useState, type FormEvent } from 'react';

import './account-modal.css';

type Member = { id: string; name: string };

async function authRequest(path: string, body?: object) {
  const res = await fetch('/api/auth/' + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { cache: 'no-store' });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export function Account({ onMember, displayName }: { displayName?:string; onMember: (id: string | null) => void }) {
  const [session, setSession] = useState<{ user: Member; session: { expiresAt: string } } | null>(null);
  const user = session?.user;
  useEffect(() => onMember(user?.id ?? null), [user?.id, onMember]);
  const [token,setToken] = useState(()=>new URLSearchParams(location.hash.slice(1)).get('resetPassword') ?? '');
  const [mode, setMode] = useState<'closed'|'login'|'signup'|'find'|'forgot'|'reset'>(token?'reset':location.hash==='#login'?'login':'closed');
  useEffect(()=>{
    if (token || location.hash === '#login') history.replaceState(history.state,'',location.pathname+location.search);
  },[token]);
  const recovery = mode==='find' || mode==='forgot' || mode==='reset';
  function switchMode(next:typeof mode) { setMessage(''); setMode(next); }

  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const open = (!user || recovery) && mode !== 'closed';
  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    element.showModal();
    return () => element.close();
  }, [open]);
  function dismiss() {
    setMessage('');
    setToken(''); setMode('closed');
  }
  useEffect(() => {
    let active = true;
    authRequest('get-session').then(session => {
      if (active) setSession(session);
    }).catch(() => { if (active) setMessage('로그인 서버에 연결할 수 없습니다.'); })
      .finally(() => { if (active) setBusy(false); });
    if (new URLSearchParams(location.search).has('authError')) {
      setMessage('소셜 로그인이 완료되지 않았습니다. 계정 선택과 정보 제공 동의를 확인해 주세요.');
    }
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!session) return;
    const deadline = Date.parse(session.session.expiresAt);
    const expire = () => {
      if (Date.now() < deadline) return;
      setSession(null);
      setMode('login');
      setMessage('로그인 시간이 만료되었습니다. 다시 로그인해 주세요.');
    };
    const timer = window.setTimeout(expire, Math.max(0, deadline - Date.now()));
    window.addEventListener('focus', expire);
    document.addEventListener('visibilitychange', expire);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', expire);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [session]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      const fields = Object.fromEntries(data);
      await authRequest(mode === 'signup' ? 'sign-up/email' : 'sign-in/email', fields);
      const current = await authRequest('get-session');
      if (!current?.session) throw new Error('세션을 확인하지 못했습니다.');
      setSession(current);
      setMode('closed');
    } catch {
      setMessage(mode === 'signup' ? '가입하지 못했습니다. 이메일과 비밀번호를 확인해 주세요.' : '로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요.');
    } finally { setBusy(false); }
  }

  async function recover(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setMessage('');
    try {
      if (mode==='find') {
        await authRequest('find-id',{name:String(data.get('name')).trim(),domain:String(data.get('domain')).trim()});
        setMessage('조건에 맞는 계정이 하나면 가입한 메일함으로 아이디와 로그인 방식을 안내해요. 스팸함도 확인해 주세요.');
      } else if (mode==='forgot') {
        await authRequest('request-password-reset',{email:String(data.get('email')).trim().toLowerCase()});
        setMessage('이메일로 가입한 계정이면 재설정 링크를 보내요. 15분 안에 메일함을 확인해 주세요.');
      } else {
        const password = String(data.get('password'));
        if (password!==data.get('confirm')) {setMessage('두 비밀번호가 일치하지 않습니다.');return;}
        await authRequest('reset-password',{token,newPassword:password});
        setToken('');
        const current = await authRequest('get-session').catch(()=>null);
        setSession(current);
        setMode(current?.user?'closed':'login'); setMessage('비밀번호를 변경했습니다.');
      }
    } catch(e) {
      const code = e instanceof Error ? e.message : '';
      setMessage(code==='503'?'복구 메일 서비스가 준비되지 않았습니다. 신고·문의에서 관리자에게 문의해 주세요.':
        code==='429'?'요청이 많습니다. 잠시 후 다시 시도해 주세요.':
        mode==='reset' && code==='400'?'재설정 링크가 만료됐거나 이미 사용됐습니다. 새 링크를 요청해 주세요.':'요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {setBusy(false);}
  }

  async function social(provider: 'google' | 'naver') {
    setBusy(true);
    setMessage('');
    try {
      const { url } = await authRequest('sign-in/social', { provider, callbackURL: '/', errorCallbackURL: '/?authError=1' });
      if (!url) throw new Error();
      location.assign(url);
    } catch { setMessage('소셜 로그인을 시작하지 못했습니다.'); setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    try { await authRequest('sign-out', {}); setSession(null); setMessage(''); }
    catch { setMessage('로그아웃하지 못했습니다. 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }

  return <section aria-label="회원 계정" className="account">
    {user ? <><strong>{displayName ?? user.name}님</strong> <button disabled={busy} onClick={logout}>로그아웃</button></>
      : <button disabled={busy} aria-haspopup="dialog" onClick={() => setMode('login')}>로그인</button>}
    {open && <dialog ref={dialog} className="auth-modal" aria-labelledby="auth-title"
      onCancel={event => { event.preventDefault(); if (!busy) dismiss(); }}>
        <div className="auth-heading"><h2 id="auth-title">{{closed:'',login:'로그인',signup:'회원가입',find:'아이디 찾기',forgot:'비밀번호 재설정',reset:'새 비밀번호 설정'}[mode]}</h2>
          <button type="button" aria-label="닫기" disabled={busy} onClick={dismiss}>×</button>
        </div>
        {recovery ? <form key={mode} onSubmit={recover}>
          {mode==='find' && <>
            <p>GameInfo 아이디는 가입 이메일이에요. 닉네임과 메일 도메인을 입력하면 해당 메일함에서 확인할 수 있어요.</p>
            <label>가입 닉네임<input name="name" autoComplete="nickname" maxLength={60} required autoFocus /></label>
            <label>메일 도메인<input name="domain" placeholder="예: naver.com" maxLength={253} required /></label>
          </>}
          {mode==='forgot' && <><p>이메일로 가입한 계정의 비밀번호를 재설정할 수 있어요.</p>
            <label>가입 이메일<input type="email" name="email" autoComplete="email" required autoFocus /></label></>}
          {mode==='reset' && <>{[['password','새 비밀번호'],['confirm','새 비밀번호 확인']].map(([name,label])=>
            <label key={name}>{label}<input name={name} type="password" minLength={12} maxLength={128} autoComplete="new-password" required /></label>)}<small>12자 이상 입력해 주세요.</small></>}
          {message && <p role="status">{message}</p>}
          <button className="auth-submit" disabled={busy}>{mode==='reset'?'비밀번호 변경':'안내 메일 요청'}</button>
          {mode==='reset' && <button type="button" disabled={busy} onClick={()=>switchMode('forgot')}>새 링크 요청</button>}
          <button type="button" disabled={busy} onClick={()=>switchMode('login')}>로그인으로 돌아가기</button>
        </form> : <><form key={mode} onSubmit={submit}>
          {mode === 'signup' && <label>닉네임 <input name="name" required maxLength={60} autoComplete="nickname" autoFocus /></label>}
          <label>이메일 <input type="email" name="email" required autoComplete="email" autoFocus={mode === 'login'} /></label>
          <label>비밀번호 <input type="password" name="password" required minLength={mode === 'signup' ? 12 : undefined}
            maxLength={128} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></label>
          {mode === 'signup' && <small>비밀번호는 12자 이상 입력해 주세요.</small>}
          {message && <p role="status">{message}</p>}
          <button className="auth-submit" disabled={busy}>{mode === 'signup' ? '가입하기' : '로그인'}</button>
        </form>
        {mode==='login' && <div className="auth-recovery"><button disabled={busy} onClick={()=>switchMode('find')}>아이디 찾기</button>
          <button disabled={busy} onClick={()=>switchMode('forgot')}>비밀번호 찾기</button></div>}
        <div className="auth-divider">또는</div>
        <button className="auth-provider google" disabled={busy} onClick={() => social('google')}>
          <svg aria-hidden="true" viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20.4 20.4 0 0 0 24 44z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8z"/><path fill="#EA4335" d="M24 12c3 0 5.6 1 7.6 3l5.7-5.7A19.3 19.3 0 0 0 24 4 20.4 20.4 0 0 0 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12z"/></svg>
          Google로 로그인</button>
        <button className="auth-provider naver" disabled={busy} onClick={() => social('naver')}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" d="M2 3h6.7l6.6 9.2V3H22v18h-6.7l-6.6-9.2V21H2z"/></svg>네이버로 로그인</button>
        <button className="auth-switch" disabled={busy} onClick={() => { setMessage(''); setMode(mode === 'signup' ? 'login' : 'signup'); }}>
          {mode === 'signup' ? '기존 계정으로 로그인' : '이메일로 회원가입'}</button>
        </>}
    </dialog>}
    {!open && message && <p role="status">{message}</p>}
  </section>;
}
