// Run on the operator's computer with a downloaded Desktop OAuth client file.
import http from 'node:http';
import {readFile,appendFile} from 'node:fs/promises';
import {randomBytes,createHash} from 'node:crypto';

async function setup() {
  const [file,sender] = process.argv.slice(2);
  if (!file || !/^[a-z0-9._+-]+@gmail\.com$/i.test(sender || '')) throw Error('사용법: node setup-gmail.js "다운로드한 JSON 경로" 발신계정@gmail.com');
  const {installed} = JSON.parse(await readFile(file,'utf8'));
  if (!installed?.client_id || !installed.client_secret) throw Error('데스크톱 앱 유형의 OAuth 클라이언트 JSON을 선택하세요.');
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const server = http.createServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const redirect = 'http://127.0.0.1:'+server.address().port+'/callback';
  let timer;
  try {
    const code = await new Promise((resolve,reject)=>{
      timer = setTimeout(()=>reject(Error('승인 시간이 초과되었습니다. 다시 실행해 주세요.')),300000);
      server.on('request',(req,res)=>{
        const url = new URL(req.url,redirect);
        if (url.pathname!=='/callback' || url.searchParams.get('state')!==state) {res.writeHead(404).end();return;}
        const value=url.searchParams.get('code');
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}).end('터미널에서 설정 결과를 확인하세요. 이 창은 닫아도 됩니다.');
        if (value) resolve(value); else reject(Error('발신 승인이 취소되었습니다.'));
      });
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({client_id:installed.client_id,redirect_uri:redirect,response_type:'code',scope:'https://www.googleapis.com/auth/gmail.send',access_type:'offline',prompt:'consent',login_hint:sender,state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')});
      console.log('이 주소를 브라우저에서 열고 '+sender+' 계정으로 승인하세요.\n'+url.href);
    });
    const response = await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(15000),
      body:new URLSearchParams({grant_type:'authorization_code',client_id:installed.client_id,client_secret:installed.client_secret,redirect_uri:redirect,code_verifier:verifier,code})});
    const data=await response.json();
    if (!response.ok || !data.refresh_token || !data.scope?.split(' ').includes('https://www.googleapis.com/auth/gmail.send')) throw Error('메일 전송 권한 또는 갱신 토큰을 받지 못했습니다. 다시 승인하세요.');
    const values={RECOVERY_MAIL_PROVIDER:'gmail',GMAIL_SENDER:sender,GMAIL_CLIENT_ID:installed.client_id,GMAIL_CLIENT_SECRET:installed.client_secret,GMAIL_REFRESH_TOKEN:data.refresh_token};
    for (const value of Object.values(values)) if (!/^[\w@.+/-]+$/.test(value)) throw Error('저장할 수 없는 설정값입니다.');
    await appendFile(new URL('.env',import.meta.url),'\n'+Object.entries(values).map(([key,value])=>key+'='+value).join('\n')+'\n',{mode:0o600});
    console.log('server/.env에 Gmail 발신 설정을 저장했습니다. 서버를 재시작하세요.');
  } finally {clearTimeout(timer);server.close();}
}
setup().catch(error=>{console.error(error.message);process.exitCode=1;});
