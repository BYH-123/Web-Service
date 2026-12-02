import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

type Details = {name:string;email:string;password:boolean};

export function Profile({onRename}:{onRename:(name:string)=>void}) {
  const [details,setDetails] = useState<Details|null>(null);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    fetch('/api/me/profile',{signal:controller.signal}).then(async response=>{
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!controller.signal.aborted) setDetails(data);
    }).catch(()=>{if (!controller.signal.aborted) setMessage('계정 정보를 불러오지 못했습니다.');});
    return ()=>controller.abort();
  },[]);
  async function save(event:FormEvent<HTMLFormElement>,password:boolean) {
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    const name=String(data.get('name')??'').trim();
    if (!password && !name) {setMessage('닉네임을 입력해 주세요.');return;}
    if (password && data.get('newPassword')!==data.get('confirm')) {setMessage('새 비밀번호가 서로 다릅니다.');return;}
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/auth/'+(password?'change-password':'update-user'),{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(password?{currentPassword:data.get('currentPassword'),newPassword:data.get('newPassword'),revokeOtherSessions:true}:{name})
      });
      if (!response.ok) throw Error();
      if (password) form.reset(); else onRename(name);
      setMessage(password?'비밀번호를 변경했습니다.':'닉네임을 저장했습니다.');
    } catch {setMessage(password?'현재 비밀번호와 로그인 상태를 확인해 주세요.':'닉네임을 저장하지 못했습니다.');}
    finally {setBusy(false);}
  }
  return <section className="support-panel account"><h1>개인정보 수정</h1>
    {details && <><p>로그인 이메일 · {details.email}</p>
      <form onSubmit={e=>save(e,false)}><label>닉네임<input name="name" maxLength={60} required defaultValue={details.name}/></label>
        <button disabled={busy}>닉네임 저장</button></form>
      {details.password && <form onSubmit={e=>save(e,true)}><h2>비밀번호 변경</h2>
        <label>현재 비밀번호<input name="currentPassword" type="password" autoComplete="current-password" required/></label>
        <label>새 비밀번호 (12자 이상)<input name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
        <label>새 비밀번호 확인<input name="confirm" type="password" autoComplete="new-password" required/></label>
        <button disabled={busy}>비밀번호 변경</button></form>}</>}
    <p role="status">{message || (!details ? '불러오는 중입니다.' : '')}</p>
  </section>;
}
