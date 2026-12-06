import { useEffect, useState } from 'react';
import { prepareCardPhoto } from './cardPhoto';

const koreanDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

export function ReleaseStatus({date, year, link, personal}: {personal?: boolean; date: string | null; year?: number | null; link?: string}) {
  const id = /^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/i.exec(link ?? '')?.[1];
  const [info, setInfo] = useState<{id: string; released: boolean; date: string | null} | null>(null);
  const [today, setToday] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      setToday(new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(new Date()));
      if (!id) return;
      try {
        const res = await fetch('/api/release-status/' + id, {signal: controller.signal});
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) setInfo({ ...data, id });
      } catch { if (!controller.signal.aborted) setInfo(null); }
    }
    void check();
    const timer = window.setInterval(check, 3600000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [id]);
  const store = info && info.id === id ? info : null;
  const current = store ? store.date : date;
  const formatted = current ? koreanDate.format(new Date(current)) : '';
  if (store?.released) return <>출시 완료{formatted && ' · ' + formatted}</>;
  if (store && date && current && current > date) return <>출시 연기 · {date} → {formatted}</>;
  if (store && date && !current) return <>출시 일정 재확인 중 · 기존 예정일 {date}</>;
  if (!id && personal && current && today && current <= today) return <>출시 완료 · {formatted}</>;
  if (current && today && current <= today) return <>{formatted} · {store ? 'Steam 출시 대기 중' : '출시 여부 확인 중'}</>;
  return <>{formatted || (year ? year + '년 예정' : '출시일 미정')}</>;
}

type Choice = { photo?: string | null; title: string; date: string; link: string };

export function MyUpcomingGames({endpoint = '/api/me/upcoming-games'}: {endpoint?: string}) {
  const [cards, setCards] = useState<Record<string, Choice>>({});
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<string | null | undefined>();
  const [processing, setProcessing] = useState(false);
  function edit(key: string) {
    setPhoto(undefined);
    setMessage('');
    setEditing(key);
  }
  const preview = photo === undefined ? cards[editing]?.photo : photo;
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, {signal: controller.signal}).then(async res => {
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!controller.signal.aborted) { setCards(data); setReady(true); }
    }).catch(() => { if (!controller.signal.aborted) setMessage('내 게임을 불러오지 못했습니다. 새로고침해 주세요.'); });
    return () => controller.abort();
  }, [endpoint]);

  async function save(key: string, choice: Choice | null) {
    setSaving(true); setMessage('');
    try {
      const res = await fetch(endpoint + '/' + key, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(choice ?? {reset:true})});
      if (!res.ok) {
        const errors: Record<number, string> = {
          400: '게임 이름(1~120자), 출시일, https:// 링크를 확인해 주세요. 이름만 입력해도 이 오류가 뜨면 서버를 최신 버전으로 재시작해 주세요.',
          401: '다시 로그인해 주세요.',
          404: '게임 저장 API를 찾지 못했습니다. 서버 버전을 확인해 주세요.',
          409: '관심작은 최대 5개까지 저장할 수 있습니다. 기존 게임을 삭제한 후 추가해 주세요.',
        };
        setMessage(`저장 실패 (HTTP ${res.status}). ${errors[res.status] ?? '서버 터미널에서 같은 시각의 오류를 확인해 주세요.'}`);
        return;
      }
      const saved: Choice | null = choice ? await res.json() : null;
      setCards(previous => {
        const next = {...previous};
        if (saved) next[key] = saved; else delete next[key];
        return next;
      });
      setEditing('');
    } catch { setMessage('서버에 연결하지 못했습니다. 다시 시도해 주세요.'); }
    finally { setSaving(false); }
  }
  const entries = Object.entries(cards);
  return <section aria-label="내가 기대하는 출시 예정 게임">
    <h2>내가 기대하는 출시 예정 게임</h2>
    {message && <p role="alert">{message}</p>}
    {ready && <>
      <p>{entries.length} / 5개 등록</p>
      <ul className="games">{entries.map(([key, game]) => <li className="game" key={key}>
        {game.photo && <img className="cover" src={game.photo} alt="" />}
        <h3>{game.title}</h3>
        <p><ReleaseStatus personal date={game.date} link={game.link} /></p>
        {game.link && <a href={game.link} target="_blank" rel="noopener noreferrer">공식 링크</a>}
        <div className="deal-controls">
          <button disabled={!!editing || saving} onClick={() => edit(key)}>수정</button>
          <button disabled={!!editing || saving} onClick={() => save(key, null)}>삭제</button>
        </div>
      </li>)}</ul>
      {editing ? <div key={editing} className="account">
        <h3>{cards[editing] ? '게임 수정' : '게임 추가'}</h3>
        <form onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            if (processing || saving) return;
            void save(editing,{photo,title:String(data.get('title')).trim(),date:String(data.get('date')),link:String(data.get('link')).trim()});
          }}>
            <label>게임 이름 <input name="title" required maxLength={120} defaultValue={cards[editing]?.title} autoFocus /></label>
            <label>출시일 (선택) <input name="date" type="date" defaultValue={cards[editing]?.date} /></label>
            <label>공식 링크 (선택) <input name="link" type="url" pattern="https://.+" placeholder="https://" defaultValue={cards[editing]?.link} /></label>
            <label>카드 사진 (선택 · 최대 10MB)
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={processing || saving}
                onChange={async event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!file) return;
                  setProcessing(true);
                  setMessage('');
                  try { setPhoto(await prepareCardPhoto(file)); }
                  catch { setMessage('사진을 읽을 수 없습니다. 10MB 이하의 JPG, PNG 또는 WebP 파일을 선택해 주세요.'); }
                  finally { setProcessing(false); }
                }} />
            </label>
            {processing && <span role="status">사진을 준비하고 있어요.</span>}
            {preview && <><img src={preview} alt="카드 사진 미리보기" style={{maxWidth:'100%', maxHeight:160, objectFit:'contain'}} />
              <button type="button" disabled={processing || saving} onClick={()=>setPhoto(null)}>사진 제거</button></>}
            <button disabled={saving || processing}>저장</button>
            <button type="button" disabled={saving || processing} onClick={() => setEditing('')}>취소</button>
          </form>
      </div> : <button disabled={saving || entries.length >= 5} onClick={() => edit(crypto.randomUUID())}>게임 추가</button>}
    </>}
  </section>;
}
