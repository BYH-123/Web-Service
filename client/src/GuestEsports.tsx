import { useEffect, useState } from 'react';

export const games = ['CS2', '리그 오브 레전드', '발로란트', '배틀그라운드', '오버워치', '이터널 리턴', '도타 2', '로켓 리그'];
export type GuestPick = {game:string; slug:string};
export const defaults = games.slice(1,4).map(game => ({game,slug:''}));

export function GuestEsportsEditor({rows}:{rows:Record<string,unknown>[]}) {
  const [picks,setPicks] = useState<GuestPick[]>([]);
  const [status,setStatus] = useState('loading');
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    fetch('/api/esports-guest',{signal:controller.signal,cache:'no-store'}).then(async r=>{
      if (!r.ok) throw Error();
      const data = await r.json();
      if (!controller.signal.aborted) {setPicks(data);setStatus('ready');}
    }).catch(()=>{if (!controller.signal.aborted) setStatus('loadError');});
    return ()=>controller.abort();
  },[attempt]);
  async function save() {
    setStatus('saving');
    try {
      const r=await fetch('/api/admin/esports-guest',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(picks)});
      if (!r.ok) throw Error();
      setStatus('saved');
    } catch {setStatus('error');}
  }
  return <fieldset disabled={status==='saving'}><legend>비로그인 사용자에게 보여줄 대회</legend>
    {status==='loading' ? '설정을 불러오는 중입니다.' : status==='loadError' ?
      <button onClick={()=>{setStatus('loading');setAttempt(v=>v+1);}}>설정 다시 불러오기</button> : <>
      {picks.map((pick,i)=>{
        const events=new Map(rows.filter(r=>r.game===pick.game && typeof r.slug==='string').map(r=>[String(r.slug),String(r.title)]));
        function change(next:GuestPick) {setPicks(prev=>prev.map((p,j)=>i===j?next:p));setStatus('ready');}
        return <p key={i}><label>종목 {i+1} <select value={pick.game} onChange={e=>change({game:e.target.value,slug:''})}>
          {games.map(g=><option key={g} disabled={picks.some((p,j)=>i!==j && p.game===g)}>{g}</option>)}</select></label>{' '}
          <label>우선 표시할 대회 <select value={pick.slug} onChange={e=>change({...pick,slug:e.target.value})}>
            <option value="">일정에 따라 자동 선택</option>
            {pick.slug && !events.has(pick.slug) && <option value={pick.slug}>기존 대회 (현재 일정 없음)</option>}
            {[...events].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label></p>;
      })}
      <button onClick={save}>비로그인 공개 설정 저장</button>
      <span role="status">{status==='saved'?' 저장했습니다.':status==='error'?' 저장하지 못했습니다. 다시 시도해 주세요.':''}</span>
    </>}
  </fieldset>;
}
