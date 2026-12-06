import { MyUpcomingGames, ReleaseStatus } from './MyUpcomingGames';
import { AdminAccess } from './AdminDashboard';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Deals } from './Deals';
import { IndustryNews } from './IndustryNews';
import { EsportsEvents } from './EsportsEvents';
import { Account } from './Account';
import './style.css';
import './dashboard.css';
import { GameCover } from './GameCover';

type Game = {
  image_url?:string | null;
  admin_id?:string;
  slot: number;
  manual_releases?: boolean;
  slug: string;
  title: string;
  audience: 'global' | 'kr';
  releases: {
    platform: string;
    confirmed_released?: boolean;
    release_date: string | null;
    release_year: number | null;
  }[];
  source_url: string;
};

type GameList =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; games: Game[] };

function Recommendations({ games }: { games: Game[] }) {
  const [area, setArea] = useState<'global'|'kr'>('global');
  const group = games.filter(game => game.audience === area);
  return <><div className="region-tabs" aria-label="추천 지역">
    {(['global','kr'] as const).map(key => <button key={key} aria-pressed={area===key} onClick={()=>setArea(key)}>{key==='global'?'글로벌':'국내'}</button>)}
  </div>
      {!group.length && <p>등록된 추천 게임이 없습니다.</p>}
      <ul className="games">{group.map(game => <li className="game" key={game.slot}>
        <GameCover imageUrl={game.image_url} url={game.source_url} />
        <h3>{game.title}</h3>
        {!game.releases.length && <p>출시일 미정</p>}
        {game.releases.map(r => <p key={r.platform}>{r.platform} · {r.confirmed_released ? '출시 완료' : <ReleaseStatus date={r.release_date} year={r.release_year}  />}</p>)}
        <a href={game.source_url} target="_blank" rel="noopener noreferrer">출처 보기</a>
      </li>)}</ul>
    </>;
}

function Home({member}:{member:string|null}) {
  const [list, setList] = useState<GameList>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadGames() {
      try {
        const response = await fetch('/api/upcoming-games', { signal: controller.signal });
        if (!response.ok) throw new Error('Game list request failed');
        const games: Game[] = await response.json();
        if (!controller.signal.aborted) setList({ status: 'ready', games });
      } catch {
        if (!controller.signal.aborted) setList({ status: 'error' });
      }
    }

    void loadGames();
    const timer = window.setInterval(loadGames, 60 * 60 * 1000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [attempt]);

  return (
    <div className="dashboard">
      <section id="upcoming" className="upcoming"><h2>출시 예정 게임</h2>
      {member && <small>추천 목록 아래의 ‘내가 기대하는 출시 예정 게임’에서 관심작을 등록할 수 있어요.</small>}
      {list.status === 'loading' && <p role="status">게임 목록을 불러오는 중입니다.</p>}
      {list.status === 'error' && (
        <div>
          <p role="alert">게임 목록을 불러오지 못했습니다.</p>
          <button onClick={() => {
            setList({ status: 'loading' });
            setAttempt(attempt + 1);
          }}>다시 시도</button>
        </div>
      )}
      {list.status === 'ready' && (
        <Recommendations games={list.games} />
      )}
      {member && <MyUpcomingGames key={member} />}
      </section>
      <Deals />
      <EsportsEvents member={member} />
      <IndustryNews />
    </div>
  );
}

function App() {
  const [member,setMember] = useState<string | null>(null);
  const [renamed,setRenamed] = useState<{id:string;name:string}|null>(null);
  return <main><header className="mast"><div><a className="brand" href="./">Game<span>Info</span></a><small className="site-intro">출시 예정 게임부터 할인, e스포츠 중계, 게임 뉴스까지 한눈에.</small></div><nav aria-label="게임 정보 바로가기">{[['upcoming','출시 예정'],['deals-heading','할인'],['esports-heading','e스포츠'],['industry-news-heading','뉴스']].map(([id,name])=><a href={'#'+id} key={id}>{name}</a>)}</nav><Account displayName={renamed?.id===member ? renamed?.name : undefined} onMember={setMember} /></header>
    <AdminAccess key={member ?? 'guest'} member={member} onRename={name=>member && setRenamed({id:member,name})}><Home member={member} /></AdminAccess>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
