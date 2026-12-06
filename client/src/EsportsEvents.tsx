import { defaults, games, type GuestPick } from './GuestEsports';
import { useEffect, useId, useState, useRef } from 'react';
import type { FormEvent } from 'react';

type EsportsEvent = {
  user_registered?: boolean;
  slug: string;
  game: string;
  title: string;
  starts_at: string;
  event_url: string | null;
  broadcast_available?: boolean;
  broadcast_group?: string;
  league?: string | null;
  series?: string | null;
  status?: string;
  streams?: string[];
  live?: boolean;
  kind?: 'match';
  watch_url: string | null;
};

const dateTime = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
});

const dayMs = 86_400_000;
const koreaOffsetMs = 9 * 60 * 60 * 1000;
const scheduleRefreshMs = 30_000;
const broadcastLeadMs = 5 * 60_000;
const broadcastGraceMs = 15 * 60_000;
const matchTime = new Intl.DateTimeFormat('ko-KR', {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul',
});

function canOpenBroadcast(event: EsportsEvent, now: number) {
  const untilStart = Date.parse(event.starts_at) - now;
  return event.live || event.broadcast_available ||
    (event.status === 'not_started' && untilStart >= -broadcastGraceMs && untilStart <= broadcastLeadMs &&
      eventSources(event).some(source => source.embed));
}

type VideoAudio = { volume: number; muted: boolean };
const defaultAudio: VideoAudio = { volume: 100, muted: true };
const audioByVideo = new Map<string, VideoAudio>();

function readVideoAudio(key: string): VideoAudio {
  const cached = audioByVideo.get(key);
  if (cached) return cached;
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (value && Number.isFinite(value.volume) && value.volume >= 0 && value.volume <= 100 &&
        typeof value.muted === 'boolean') return { volume: value.volume, muted: value.muted };
  } catch { /* Playback also works with storage disabled. */ }
  return defaultAudio;
}

function saveVideoAudio(key: string, audio: VideoAudio) {
  audioByVideo.set(key, audio);
  try { localStorage.setItem(key, JSON.stringify(audio)); }
  catch { /* Keep this setting in memory if storage is unavailable. */ }
}

type BroadcastSource = { platform: string; url: string; embed?: string };

function broadcastSource(watchUrl: string | null): BroadcastSource | null {
  if (!watchUrl) return null;
  const url = URL.canParse(watchUrl) ? new URL(watchUrl) : null;
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null;

  const youtubeId = url.hostname === 'youtu.be'
    ? url.pathname.match(/^\/([^/]+)\/?$/)?.[1]
    : ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com'].includes(url.hostname)
      ? url.searchParams.get('v') ?? url.pathname.match(/^\/(?:live|embed|shorts)\/([^/]+)\/?$/)?.[1]
      : null;
  if (youtubeId && /^[\w-]{11}$/.test(youtubeId)) {
    return {
      platform: 'YouTube',
      url: `https://www.youtube.com/watch?v=${youtubeId}`,
      embed: `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&mute=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`,
    };
  }
  if (['www.twitch.tv','twitch.tv','m.twitch.tv'].includes(url.hostname)) {
    const path = url.pathname.replace(/\/$/, '');
    const vod = path.match(/^\/videos\/(\d+)$/)?.[1];
    if (vod || /^\/[a-z0-9_]{1,25}$/i.test(path)) return { platform: 'Twitch', url: 'https://www.twitch.tv' + path,
      embed: 'https://player.twitch.tv/?' + (vod ? 'video=v' + vod : 'channel=' + path.slice(1)) + '&parent=' + encodeURIComponent(location.hostname) + '&autoplay=true&muted=true' };
  }
  const path = url.pathname.replace(/\/$/, '');
  if (['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname) &&
      /^\/(?:@(?:[\w.-]|%[\da-f]{2})+|(?:channel|c|user)\/[\w.-]+)(?:\/(?:live|streams))?$/i.test(path)) {
    const channel = path.match(/^\/channel\/(UC[\w-]{22})(?:\/(?:streams|live))?$/)?.[1];
    return { platform: 'YouTube', url: `https://www.youtube.com${path}`,
      embed: channel ? `https://www.youtube-nocookie.com/embed/live_stream?channel=${channel}&autoplay=1&mute=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}` : undefined };
  }
  return null;
}

function eventSources(event: EsportsEvent) {
  const sources = new Map<string, BroadcastSource>();
  for (const url of [...(event.streams ?? []), event.watch_url]) {
    const source = broadcastSource(url);
    if (source) {
      sources.set(source.url, source);
      continue;
    }
    const link = url && URL.canParse(url) ? new URL(url) : null;
    if (!link || link.protocol !== 'https:' || link.username || link.password || link.port) continue;
    const host = link.hostname.replace(/^www\./, '');
    if (/(^|\.)chzzk\.naver\.com\.?$/i.test(host)) continue;
    const channel = link.pathname.match(/^\/([\w-]+)\/?$/)?.[1];
    let embed: string | undefined;
    if (channel && host === 'twitch.tv' && !['directory', 'downloads', 'videos', 'settings'].includes(channel)) {
      embed = `https://player.twitch.tv/?channel=${channel}&parent=${encodeURIComponent(location.hostname)}&autoplay=true&muted=true`;
    } else if (channel && host === 'kick.com' && !['categories', 'browse', 'search'].includes(channel)) {
      embed = `https://player.kick.com/${channel}?autoplay=true&muted=true`;
    }
    const platform = host === 'twitch.tv' || host.endsWith('.twitch.tv') ? 'Twitch'
      : host === 'kick.com' ? 'Kick'
      : host === 'sooplive.co.kr' || host.endsWith('.sooplive.co.kr') ? 'SOOP'
      : host;
    sources.set(link.href, { url: link.href, platform, embed });
  }
  return [...sources.values()].sort((a, b) => Number(b.platform === 'YouTube') - Number(a.platform === 'YouTube'));
}

function SourceLink({ source, directory = false }: { source: BroadcastSource; directory?: boolean }) {
  const channel = ['Twitch', 'Kick', 'SOOP'].includes(source.platform) ? new URL(source.url).pathname.split('/')[1] : '';
  return <a href={source.url} target="_blank" rel="noopener noreferrer">
    {directory ? "대회 채널 보기" : `${source.platform}${channel ? ` (${channel})` : ""}에서 시청`} ↗
  </a>;
}

function Broadcast({ title, sources, eventUrl }: { title: string; sources: BroadcastSource[]; eventUrl?: string | null }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [retry, setRetry] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const playerId = useId();
  const playable = sources.filter(item => item.embed && !failed.includes(item.url));
  const [preferred, setPreferred] = useState('');
  const current = playable.find(item => item.url === preferred) ?? playable[0] ?? [...sources].reverse().find(item => item.embed);
  const source = current?.url;
  const embed = current?.embed;
  useEffect(() => {
    if (!source || !embed?.startsWith('https://www.youtube-nocookie.com/')) return;
    const player = frame.current?.contentWindow;
    if (!player) return;
    const origin = new URL(embed).origin;
    const audioKey = 'esports-audio:' + source;
    let audio = readVideoAudio(audioKey);
    let restoredAudio = false;
    let pendingVolume: number | undefined;
    let pendingMute: boolean | undefined;
    let audioRestoreDeadline = 0;
    const deadline = Date.now() + 15_000;
    let ready = false;
    let joinedLive = false;
    let telemetry: { duration?: number; currentTime?: number; playerState?: number; videoData?: { isLive?: boolean }; volume?: number; muted?: boolean } = {};
    function send(command: object) {
      player?.postMessage(JSON.stringify({ id: playerId, channel: 'widget', ...command }), origin);
    }
    function receive(e: MessageEvent) {
      if (e.source !== player || e.origin !== origin) return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!ready && (msg?.event === 'onReady' || msg?.event === 'initialDelivery')) {
        ready = true;
        send({ event: 'command', func: 'addEventListener', args: ['onError'] });
      }
      if (msg?.event === 'onError') setFailed(previous => [...previous, source!]);
      if (!['initialDelivery', 'infoDelivery'].includes(msg?.event)) return;
      telemetry = { ...telemetry, ...msg.info };
      const { duration, currentTime, playerState, videoData } = telemetry;
      const reportedVolume = msg.info?.volume;
      const reportedMute = msg.info?.muted;
      if (!restoredAudio && playerState === 1) {
        // Start muted to allow autoplay, then apply the user's settings for this video.
        restoredAudio = true;
        audioRestoreDeadline = Date.now() + 1_000;
        if (telemetry.volume !== audio.volume) {
          pendingVolume = audio.volume;
          send({ event: 'command', func: 'setVolume', args: [audio.volume] });
        }
        if (telemetry.muted !== audio.muted) {
          pendingMute = audio.muted;
          send({ event: 'command', func: audio.muted ? 'mute' : 'unMute', args: [] });
        }
      } else if (restoredAudio) {
        let { volume, muted } = audio;
        if (Date.now() >= audioRestoreDeadline) {
          pendingVolume = undefined;
          pendingMute = undefined;
        }
        if (Number.isFinite(reportedVolume) && reportedVolume >= 0 && reportedVolume <= 100) {
          if (pendingVolume === undefined) volume = reportedVolume;
          else if (pendingVolume === reportedVolume) pendingVolume = undefined;
        }
        if (typeof reportedMute === 'boolean') {
          if (pendingMute === undefined) muted = reportedMute;
          else if (pendingMute === reportedMute) pendingMute = undefined;
        }
        if (volume !== audio.volume || muted !== audio.muted) {
          audio = { volume, muted };
          saveVideoAudio(audioKey, audio);
        }
      }
      if (joinedLive || Date.now() >= deadline) return;
      if (videoData?.isLive === true && playerState === 1 && typeof duration === 'number' &&
          typeof currentTime === 'number' && duration > 0) {
        joinedLive = true;
        // A fresh player normally starts near live. Correct a restored DVR position once.
        if (duration - currentTime > 15) send({ event: 'command', func: 'seekTo', args: [duration, true] });
      }
    }
    window.addEventListener('message',receive);
    const timer = setInterval(() => { if (!ready) send({ event: 'listening' }); },500);

    return () => { clearInterval(timer); window.removeEventListener('message',receive); };
  },[source,embed,playerId,retry]);
  return <>
    {embed && <iframe ref={frame} id={playerId} key={embed + retry} className="esports-player" src={embed} title={title} allow="autoplay; fullscreen" allowFullScreen />}
    {current && !playable.length && <button onClick={() => { setFailed([]); setRetry(value => value + 1); }}>중계 다시 재생</button>}
    {sources.filter(item => item.embed).map(item => <button key={item.url} type="button" aria-pressed={item.url === source}
      onClick={() => { setPreferred(item.url); setFailed(previous => previous.filter(url => url !== item.url)); }}>{item.platform}</button>)}
    {!embed && <p>{sources.length ? '아래 링크에서 중계를 시청할 수 있어요.' : '경기 데이터에 중계 주소가 아직 제공되지 않았어요.'}</p>}
    {sources.map(item => <SourceLink key={item.url} source={item} />)}
    {!sources.length && eventUrl && <a href={eventUrl} target="_blank" rel="noopener noreferrer">공식 일정 보기 ↗</a>}
  </>;
}

type CustomGame = { live_url?: string; twitch_url?: string; schedule_url?: string; schedule?: { title: string; starts_at: string }[] | null; name: string; url?: string | null; starts_at?: string | null };
type Settings = {
  games?: string[];
  selectedGames?: string[];
  slots?: (null | { match: string } | { title: string; url: string })[];
  customGames?: Record<string, CustomGame>;
};

type Schedule = { matches: EsportsEvent[]; scheduleAvailable: boolean; liveAvailable: boolean };

const interestLimit = 3;
const customGameLimit = 3;
const officialChannels: Record<string, string> = {
  '배틀그라운드': 'https://www.youtube.com/@pubgesportskr/live',
  '리그 오브 레전드': 'https://www.youtube.com/@lolesports/streams',
  '발로란트': 'https://www.youtube.com/@ValorantEsports/streams',
  'CS2': 'https://www.youtube.com/@PGL/streams',
  '도타 2': 'https://www.youtube.com/channel/UCTQKT5QqO3h7y32G8VzuySQ/streams',
  '로켓 리그': 'https://www.youtube.com/channel/UCdKuPY64fEpI4cdlBSyvEJw/streams',
  '오버워치': 'https://www.youtube.com/channel/UCiAInBL9kUzz1XRxk66v-gw/streams',
  '이터널 리턴': 'https://www.youtube.com/@EternalReturnKR/streams',
};

function gameKey(name: string) {
  return name.trim().normalize('NFKC').toLowerCase();
}

function cleanTitle(title: string) {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function featuredMatch(event: EsportsEvent, matches: EsportsEvent[], now: number) {
  const candidates = matches.filter(match => match.game === event.game && canOpenBroadcast(match, now) &&
    ((event.broadcast_group && match.broadcast_group === event.broadcast_group) ||
      [match.league, match.series].some(title => title && cleanTitle(title) === cleanTitle(event.title))));
  return candidates.find(match => match.live && eventSources(match).some(source => source.embed))
    ?? candidates.find(match => match.live && eventSources(match).length)
    ?? candidates.find(match => match.live) ?? candidates[0];
}

function EventCard({ card, matches, now, fallback }: {
  card: EsportsEvent; matches: EsportsEvent[]; now: number; fallback: BroadcastSource | null;
}) {
  const match = card.kind === 'match' ? undefined : featuredMatch(card, matches, now);
  const event = match ?? card;
  const sources = eventSources(event);
  const eventUrl = event.event_url && !/(^|\.)chzzk\.naver\.com\.?$/i.test((URL.canParse(event.event_url) ? new URL(event.event_url).hostname : '')) ? event.event_url : null;
  if (event.game === '오버워치' && (!sources.length || event.live)) {
    for (const url of [officialChannels['오버워치'], 'https://www.twitch.tv/ow_esports']) {
      const extra = broadcastSource(url);
      if (extra && !sources.some(item => item.url === extra.url)) sources.push(extra);
    }
    sources.sort((a,b) => Number(b.platform === 'YouTube') - Number(a.platform === 'YouTube'));
  }
  const mayPlay = card.user_registered || event.game === '오버워치' || canOpenBroadcast(event, now) ||
    ((event.kind !== 'match' || event.status === 'finished') &&
      sources.some(source => source.platform === 'YouTube' && source.embed && !source.embed.includes('/embed/live_stream?')));
  return (
    <div className="game esports-event-card">
      <p>{event.game}</p>
      <h3>{card.title}</h3>
      {match ? <p>{match.title}</p> : event.kind === 'match' && (event.series || event.league) && <p>{event.series || event.league}</p>}
      <p>시작 <time dateTime={event.starts_at}>{dateTime.format(new Date(event.starts_at))}</time> (KST)</p>
      {!sources.length && fallback && <SourceLink source={fallback} directory />}
      {mayPlay && (sources.length > 0 || !fallback)
        ? <Broadcast key={event.slug} title={event.title + ' 중계'} sources={sources} eventUrl={eventUrl} />
        : sources.length ? sources.map(source => <SourceLink key={source.url} source={source} />)
        : eventUrl && <a href={eventUrl} target="_blank" rel="noopener noreferrer">공식 일정 보기 ↗</a>}
    </div>
  );
}

export function EsportsEvents({ member }: { member: string | null }) {
  const [featured, setFeatured] = useState<EsportsEvent[]>([]);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  const matches = schedule?.matches ?? [];

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function loadSchedule() {
      try {
        const response = await fetch('/api/esports-events?today=1&schedule=1', { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result: Schedule = await response.json();
        if (!controller.signal.aborted) setSchedule(result);
      } catch {
        if (!controller.signal.aborted) setSchedule(previous => ({ matches: previous?.matches ?? [], scheduleAvailable: false, liveAvailable: false }));
      } finally {
        if (!controller.signal.aborted) {
          const now = Date.now();
          setCheckedAt(now);
          const nextDay = dayMs - (now + koreaOffsetMs) % dayMs;
          timer = setTimeout(loadSchedule, Math.min(scheduleRefreshMs, nextDay));
        }
      }
    }

    void loadSchedule();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/esports-events', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const result: EsportsEvent[] = await response.json();
      if (!controller.signal.aborted) {
        setFeatured(result);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFeatured([]);
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="esports" aria-labelledby="esports-heading">
      <h2 id="esports-heading">대회·방송</h2>
      <small>GameInfo에서는 유튜브와 트위치 중계를 선택해 볼 수 있어요.</small>
      <EsportsBoard key={member ?? 'guest'} member={member} featured={featured} matches={matches} now={checkedAt}
        schedule={schedule} refresh={() => setAttempt(current => current + 1)} />
    </section>
  );
}

export function MemberEsportsSettings({member, endpoint}: {member: string; endpoint: string}) {
  return <section className="esports"><h2>대회·방송</h2>
    <EsportsBoard member={member} endpoint={endpoint} settingsOnly featured={[]} matches={[]}
      now={Date.now()} schedule={null} refresh={() => {}} />
  </section>;
}

function EsportsBoard({ member, featured, matches, now, schedule, refresh, endpoint = '/api/me/esports', settingsOnly = false }: {
  endpoint?: string; settingsOnly?: boolean;
  member: string | null; featured: EsportsEvent[]; matches: EsportsEvent[]; now: number;
  schedule: Schedule | null; refresh: () => void;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [settingsError, setSettingsError] = useState(false);
  const koreaDay = Math.floor((now + koreaOffsetMs) / dayMs);
  const [settingsAttempt, setSettingsAttempt] = useState(0);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [savingSelection, setSavingSelection] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const [managing, setManaging] = useState(settingsOnly);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState('');
  const [guest,setGuest] = useState<GuestPick[]>(defaults);
  const [chosenGame, setSelectedGame] = useState('');
  const [selectedMatch, setSelectedMatch] = useState('');

  useEffect(() => {
    if (!member) return;
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const result: Settings = await response.json();
      if (!controller.signal.aborted) {
        setSettings(result);
        setSettingsError(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setSettingsError(true);
    });
    return () => controller.abort();
  }, [member, endpoint, settingsAttempt, koreaDay]);

  const customGames = { ...settings?.customGames };
  // Older profiles can already have manually entered broadcasts.
  for (const slot of settings?.slots ?? []) {
    if (slot && 'url' in slot && !Object.hasOwn(customGames, gameKey(slot.title))) {
      Object.defineProperty(customGames, gameKey(slot.title), { value: { name: slot.title, url: slot.url }, enumerable: true });
    }
  }
  const options = new Map(games.map(game => [game, game]));
  for (const [key, game] of Object.entries(customGames)) options.set('custom:' + key, game.name);
  const savedGames = (settings?.selectedGames ?? settings?.games ?? [])
    .filter(game => options.has(game)).slice(0, interestLimit);
  useEffect(()=>{
    if (member) return;
    const controller=new AbortController();
    const load=async ()=>{
      try {
        const r=await fetch('/api/esports-guest',{signal:controller.signal,cache:'no-store'});
        if (r.ok) {const data=await r.json(); if (!controller.signal.aborted) setGuest(data);}
      } catch { /* Keep the last available selection. */ }
    };
    void load();
    const timer=setInterval(load,scheduleRefreshMs);
    return ()=>{controller.abort();clearInterval(timer);};
  },[member]);
  const gameOptions = member ? savedGames : guest.map(p=>p.game);
  const selectedGame = !member && !gameOptions.includes(chosenGame) ? '' : chosenGame;
  const preferred = !member && guest.find(p=>p.game===selectedGame)?.slug;

  function chooseGame(game: string) {
    setSelectedGame(game);
    setSelectedMatch('');
  }

  async function saveSelection() {
    if (!member || !draft || savingSelection || saving) return;
    setSavingSelection(true);
    setSelectionError('');
    try {
      const response = await fetch(endpoint + '/selection', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selectedGames: draft }),
      });
      if (!response.ok) throw new Error();
      const result: { selectedGames: string[] } = await response.json();
      setSettings(previous => ({ ...previous, selectedGames: result.selectedGames }));
      if (!result.selectedGames.includes(selectedGame)) chooseGame(result.selectedGames[0] ?? '');
      setDraft(null);
      setEditing(null);
    } catch {
      setSelectionError('관심 종목 선택을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSavingSelection(false);
    }
  }

  async function saveGame(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!member || !settings || editing === null || saving) return;
    setAddError('');
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('gameName') ?? '').trim();
    const url = String(fields.get('gameUrl') ?? '').trim();
    const source = broadcastSource(url);
    const key = gameKey(name);
    if (!key) {
      setAddError('게임 이름을 입력해 주세요.');
      return;
    }
    if (url && (source?.platform !== 'YouTube' || source.url.length > 500)) {
      setAddError('YouTube의 영상·방송·채널 주소를 입력해 주세요.');
      return;
    }
    if ((key !== editing && Object.hasOwn(customGames, key)) || games.some(game => gameKey(game) === key)) {
      setAddError('이미 관심 종목에 있는 게임입니다.');
      return;
    }
    const date = String(fields.get('startsAt') ?? '');
    const startsAt = date ? new Date(date + '+09:00') : null;
    if (startsAt && !Number.isFinite(startsAt.getTime())) {
      setAddError('경기 시작 일시를 확인해 주세요.');
      return;
    }
    const scheduleUrl = String(fields.get('scheduleUrl') ?? '').trim();
    if (scheduleUrl && !scheduleUrl.startsWith('https://')) { setAddError('HTTPS 경기 일정 링크를 입력해 주세요.'); return; }
    if (!scheduleUrl && !startsAt && !editing) { setAddError('경기 시작 일시 또는 일정 링크를 입력해 주세요.'); return; }
    const twitchInput = String(fields.get('twitchUrl') ?? '').trim();
    const twitch = broadcastSource(twitchInput);
    if (twitchInput && twitch?.platform !== 'Twitch') { setAddError('Twitch 채널 또는 영상 주소를 입력해 주세요.'); return; }
    const newGame = { name, twitch_url: twitch?.url, schedule_url: scheduleUrl, url: source?.url ?? null, starts_at: startsAt?.toISOString(), selectIfRoom: true };
    setSaving(true);
    try {
      const response = await fetch(endpoint + '/games' + (editing ? '/' + encodeURIComponent('custom:' + editing) : ''), {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newGame),
      });
      if (response.status === 409) {
        const result: { code?: string } = await response.json().catch(() => ({}));
        setAddError(result.code === 'registration_limit' ? '직접 등록은 최대 3개까지 가능합니다.' : '이미 등록한 종목입니다.');
        return;
      }
      if (!response.ok) throw new Error();
      const next: Settings = await response.json();
      setSettings(next);
      const id = 'custom:' + key;
      if ((!editing || selectedGame === 'custom:' + editing) && next.selectedGames?.includes(id)) chooseGame(id);
      refresh();
      setEditing(null);
    } catch {
      setAddError('관심 종목을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteGame(key: string, name: string) {
    if (saving || !window.confirm(`직접 등록한 ‘${name}’을 삭제할까요?`)) return;
    setSaving(true);
    setAddError('');
    try {
      const response = await fetch(endpoint + '/games/' + encodeURIComponent('custom:' + key), { method: 'DELETE' });
      if (!response.ok) throw new Error();
      const next: Settings = await response.json();
      setSettings(next);
      if (selectedGame === 'custom:' + key) chooseGame('');
      setEditing(null);
    } catch {
      setAddError('종목을 삭제하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  const editedGame = editing ? customGames[editing] : undefined;
  const registeredCount = Object.keys(customGames).length;
  const custom = selectedGame.startsWith('custom:') ? customGames[selectedGame.slice(7)] : undefined;
  const dayStart = Math.floor((now + koreaOffsetMs) / dayMs) * dayMs - koreaOffsetMs;
  const listedMatches: EsportsEvent[] = [];
  for (const id of gameOptions) {
    if (selectedGame && id !== selectedGame) continue;
    const registered = id.startsWith('custom:') ? customGames[id.slice(7)] : undefined;
    const matching = matches.filter(match => registered
      ? gameKey(match.game) === gameKey(registered.name)
      : match.game === id);
    listedMatches.push(...matching.map(match => registered
      ? { ...match, user_registered:true, streams: [...(match.streams ?? []), ...[registered.live_url ?? registered.url, registered.twitch_url].filter((s): s is string => !!s)], watch_url: match.watch_url ?? registered.url ?? null } : match));
    for (const row of registered?.schedule ?? []) {
      if (!registered || listedMatches.some(match => match.game === registered.name && match.title === row.title && match.starts_at === row.starts_at)) continue;
      listedMatches.push({ user_registered:true, slug: JSON.stringify([id, row.title, row.starts_at]), title: row.title, game: registered.name,
        starts_at: row.starts_at, kind: 'match', status: 'not_started', streams: [registered.live_url ?? registered.url, registered.twitch_url].filter((s): s is string => !!s), watch_url: registered.url ?? null, event_url: registered.schedule_url ?? null });
    }
    if (!registered?.schedule_url && registered?.starts_at && !matching.some(match => Date.parse(match.starts_at) === Date.parse(registered.starts_at!))) {
      listedMatches.push({ user_registered:true, slug: id, title: registered.name, game: registered.name, kind: 'match',
        starts_at: registered.starts_at, streams: [registered.live_url ?? registered.url, registered.twitch_url].filter((s): s is string => !!s), watch_url: registered.url ?? null, event_url: null,
        broadcast_available: now >= Date.parse(registered.starts_at) - broadcastLeadMs &&
          Date.parse(registered.starts_at) >= dayStart });
    }
  }
  listedMatches.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  function isToday(match: EsportsEvent) {
    const start = Date.parse(match.starts_at);
    return start >= dayStart && start < dayStart + dayMs;
  }
  const today = listedMatches.filter(isToday);
  const tournaments = selectedGame && !custom ? featured.filter(event => event.game === selectedGame) : [];
  const events = [...tournaments, ...listedMatches.filter(match => match.live || match.broadcast_available || isToday(match))];
  const featuredWithStream = tournaments.find(event => featuredMatch(event, matches, now));
  const card = selectedGame ? events.find(event => event.slug === selectedMatch)
    ?? (preferred && events.find(event=>event.slug===preferred) || featuredWithStream || events.find(event => event.live && eventSources(event).some(source => source.embed))
      || events.find(event => event.live && eventSources(event).length)
      || events.find(event => event.live) || events.find(event => canOpenBroadcast(event, now))
      || today.find(event => Date.parse(event.starts_at) >= now) || events[0]) : undefined;
  const fallback = selectedGame && Object.hasOwn(officialChannels, selectedGame)
    ? broadcastSource(officialChannels[selectedGame]) : null;
  const customSources = [custom?.live_url ?? custom?.url, custom?.twitch_url].map(url => broadcastSource(url ?? null)).filter((s): s is BroadcastSource => !!s);

  return (
    <>
      <h3>시청할 게임 종목</h3>
      {settingsOnly ? <p>{settings ? savedGames.map(id => options.get(id)).join(' · ') || '선택한 종목이 없습니다.' : ''}</p> : <div className="esports-controls esports-game-picker" role="group" aria-label="시청할 게임 종목">
        {gameOptions.map(game => (
          <button type="button" key={game} aria-pressed={selectedGame === game} onClick={() => chooseGame(game)}>{options.get(game)}</button>
        ))}

      </div>}
      {member && settings && !savedGames.length && draft === null && <p>대회와 방송을 볼 관심 종목을 최대 {interestLimit}개 선택해 주세요.</p>}
      {settingsError && <p role="alert">관심 종목을 불러오지 못했습니다.{' '}
        <button type="button" onClick={() => setSettingsAttempt(current => current + 1)}>다시 시도</button></p>}
      {member && <div className="esports-tools">
        <section aria-label="관심 종목 선택">
          <button type="button" disabled={!settings || savingSelection || saving} aria-expanded={draft !== null} onClick={() => {
          setDraft(current => current === null ? [...savedGames] : null);
          setManaging(false);
          setEditing(null);
          setSelectionError('');
        }}>관심 종목 선택</button>
      {draft !== null && (
        <div className="esports-settings">
          <fieldset disabled={savingSelection || saving}>
            <legend>볼 종목 선택 ({draft.length}/{interestLimit})</legend>
            {[...options].map(([id, name]) => (
              <label key={id}>
                <input type="checkbox" checked={draft.includes(id)}
                  disabled={!draft.includes(id) && draft.length >= interestLimit}
                  onChange={event => {
                    const checked = event.target.checked;
                    setDraft(previous => previous && (checked && previous.length < interestLimit
                      ? [...previous, id] : previous.filter(game => game !== id)));
                  }} /> {name}
              </label>
            ))}
          </fieldset>
          {selectionError && <p role="alert">{selectionError}</p>}
          <div className="deal-controls">
            <button type="button" disabled={saving || savingSelection} onClick={() => void saveSelection()}>선택 저장</button>
            <button type="button" disabled={saving || savingSelection} onClick={() => { setDraft(null); setEditing(null); }}>취소</button>
          </div>
        </div>
      )}
        </section>
        <section aria-label="직접 등록 게임 관리">
          <button type="button" disabled={!settings || savingSelection || saving} aria-expanded={managing} onClick={() => {
          setManaging(current => !current);
          setDraft(null);
          setEditing(null);
          setAddError('');
        }}>직접 등록 관리</button>
      {member && managing && (
        <section className="esports-settings" aria-label="직접 등록 관리">
          <h4>직접 등록한 게임 ({registeredCount}/{customGameLimit})</h4>
          {registeredCount > 0 && <ul>
            {Object.entries(customGames).map(([key, game]) => (
              <li key={key} className="deal-controls">
                <span>{game.name}</span>
                <button type="button" disabled={saving} aria-label={game.name + ' 수정'} onClick={() => {
                  setEditing(key);
                  setAddError('');
                }}>수정</button>
                <button type="button" disabled={saving} aria-label={game.name + ' 삭제'} onClick={() => void deleteGame(key, game.name)}>삭제</button>
              </li>
            ))}
          </ul>}
          <button type="button" disabled={saving || registeredCount >= customGameLimit} onClick={() => {
            setEditing('');
            setAddError('');
          }}>+ 게임 추가</button>
          {editing !== null && <form key={editing} className="esports-settings" aria-label={editing ? '등록 게임 수정' : '등록 게임 추가'} onSubmit={saveGame}>
            <label>게임 이름 <input name="gameName" defaultValue={editedGame?.name} required maxLength={80} disabled={saving} /></label>
            <div className="schedule-link-field">
              <label htmlFor="esports-schedule-url">경기 일정 링크 (선택)</label>
              <details>
                <summary aria-label="경기 일정 링크 등록 방법" title="경기 일정 링크 등록 방법">ⓘ</summary>
                <ol>
                  <li>대회 공식 사이트에서 경기 날짜와 시간이 표시된 일정 페이지를 여세요. ‘캘린더 구독’이나 ‘iCal’이 있다면 공개 .ics 링크를 복사하세요.</li>
                  <li>https://로 시작하는 주소를 아래 칸에 붙여 넣으세요. 예를 들어 콜 오브 듀티 리그는 <a href="https://www.callofdutyleague.com/en-us/schedule" target="_blank" rel="noreferrer">공식 일정 페이지</a> 주소를 그대로 사용하면 됩니다. YouTube·Twitch 주소는 각각의 방송 칸에 입력하세요.</li>
                  <li>저장 후 해당 게임을 관심 종목으로 선택하고 ‘오늘의 경기 일정’에서 한국 시간 기준 당일 경기를 확인하세요.</li>
                  <li>일정을 읽지 못했다면 로그인 없이 열리는 공식 일정인지 확인하세요. 일반 페이지는 구조화된 경기 정보가 있어야 합니다. 지원되는 주소가 없으면 일정 링크를 비우고 아래에 경기 시작 일시를 한국 시간으로 직접 입력하세요.</li>
                </ol>
              </details>
              <input id="esports-schedule-url" name="scheduleUrl" type="url" maxLength={2000} disabled={saving}
                defaultValue={editedGame?.schedule_url ?? ''} placeholder="https://…" />
            </div>
            <label>경기 시작 일시 (한국 시간) <input name="startsAt" type="datetime-local" disabled={saving}
              defaultValue={editedGame?.starts_at
                ? new Date(Date.parse(editedGame.starts_at) + koreaOffsetMs).toISOString().slice(0, 16)
                : editing ? '' : new Date(Date.now() + koreaOffsetMs).toISOString().slice(0, 16)} /></label>
            <label>Twitch 채널·영상 주소 (선택) <input name="twitchUrl" type="url" defaultValue={editedGame?.twitch_url ?? ''} disabled={saving} /></label>
            <label>YouTube 방송 주소 (선택) <input name="gameUrl" type="url" maxLength={500} disabled={saving}
              defaultValue={editedGame?.url ?? ''} placeholder="https://…" /></label>
            <div className="deal-controls">
              <button type="submit" disabled={saving}>{editing ? '변경 저장' : '추가'}</button>
              <button type="button" disabled={saving} onClick={() => { setEditing(null); setAddError(''); }}>취소</button>
            </div>
          </form>}
          {addError && <p role="alert">{addError}</p>}
        </section>
      )}
        </section>
      </div>}
      {!settingsOnly && <>
      {gameOptions.some(id => (!selectedGame || selectedGame === id) && id.startsWith('custom:') && customGames[id.slice(7)]?.schedule === null) && <p role="status">등록한 링크에서 경기 일정을 읽지 못했습니다. 직접 등록 관리에서 링크를 확인해 주세요.</p>}
      {card && events.length > 1 && (
        <div className="esports-controls">
          <button type="button" aria-label="이전 경기" onClick={() => setSelectedMatch(events[(events.indexOf(card) + events.length - 1) % events.length].slug)}>←</button>
          <select aria-label="대회 또는 경기 선택" value={card.slug} onChange={event => setSelectedMatch(event.target.value)}>
            {events.map(event => <option key={event.slug} value={event.slug}>{event.title}</option>)}
          </select>
          <button type="button" aria-label="다음 경기" onClick={() => setSelectedMatch(events[(events.indexOf(card) + 1) % events.length].slug)}>→</button>
        </div>
      )}
      {card && <EventCard key={card.slug} card={card} matches={matches} now={now} fallback={fallback} />}
      {custom && !card && <div className="game esports-event-card">
        <h3>{custom.name}</h3>
        {!custom.schedule_url && custom.starts_at && <p>등록한 경기 시작 {dateTime.format(new Date(custom.starts_at))} (KST)</p>}
        {!!customSources.length && <Broadcast key={selectedGame} title={custom.name + ' 중계'} sources={customSources} />}
      </div>}
      {!card && !custom && fallback && <div className="game esports-event-card">
        <h3>{selectedGame}</h3>
         {selectedGame === '오버워치' ? <Broadcast title="오버워치 공식 중계" sources={[fallback, broadcastSource('https://www.twitch.tv/ow_esports')!]} /> : <SourceLink source={fallback} directory />}
      </div>}
      {(!member || savedGames.length > 0) && <section className="esports-schedule" aria-labelledby="esports-schedule-heading">
        <div className="esports-schedule-header">
          <h3 id="esports-schedule-heading">오늘의 경기 일정 <span>(한국 시간)</span></h3>
          <div className="esports-schedule-actions">
            {selectedGame && <button type="button" onClick={() => chooseGame('')}>{member ? '선택한 종목 일정 보기' : '전체 경기 보기'}</button>}
            <button type="button" onClick={refresh}>경기 새로고침</button>
          </div>
        </div>
        {!schedule && <p role="status">경기 일정을 확인하고 있습니다.</p>}
        {schedule && !schedule.scheduleAvailable && !(selectedGame && today.length) && <p role="status">{today.length ? '일부 종목의 일정을 확인하지 못했습니다.' : '오늘 경기 일정을 확인하지 못했습니다.'}</p>}
        {schedule?.scheduleAvailable && !schedule.liveAvailable && <p role="status">실시간 진행 상태를 확인하지 못했습니다.</p>}
        {schedule?.scheduleAvailable && !today.length && <p>{selectedGame ? `오늘 ${options.get(selectedGame)} 경기 일정이 없습니다.` : '오늘 경기 일정이 없습니다.'}</p>}
        {!!today.length && (
          <ul className="esports-schedule-list" role="list" tabIndex={0} aria-labelledby="esports-schedule-heading">
            {today.map(match => (
                <li key={match.slug}>
                  <button className="esports-schedule-row" type="button"
                    aria-pressed={card?.slug === match.slug} onClick={() => { setSelectedGame(gameOptions.find(id => gameKey(options.get(id) ?? id) === gameKey(match.game)) ?? match.game); setSelectedMatch(match.slug); }}>
                    <time dateTime={match.starts_at}>{matchTime.format(new Date(match.starts_at))}</time>
                    <span className="esports-schedule-match">
                      <strong>{match.title}</strong>
                      <span>{match.game}{match.league && ` · ${match.league}`}</span>
                    </span>
                  </button>
                </li>
            ))}
          </ul>
        )}
      </section>}
      </>}
    </>
  );
}
