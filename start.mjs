import {createServer} from 'node:http';
import {mkdir, readFile, readdir, rename, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {makeApp} from './server.mjs';

const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 20) throw new Error('ADMIN_PASSWORD에 20자 이상의 임의 비밀번호를 설정하세요.');
const store = process.env.LISTING_DATA_DIR || './listing-data';
await mkdir(store,{recursive:true});
const disk = {
  async get(key) {
    try {
      const body = await readFile(join(store,key + '.json'),'utf8');
      return {json:() => JSON.parse(body)};
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      return null;
    }
  },
  async put(key,body) {
    const target = join(store,key + '.json');
    const temp = target + '.' + crypto.randomUUID() + '.tmp';
    await writeFile(temp,body,{mode:0o600});
    await rename(temp,target);
  },
  async list() {
    const names = (await readdir(store)).filter(f => /^listing-[a-f0-9-]{36}\.json$/.test(f));
    const objects = await Promise.all(names.map(async file => {
      const object = await disk.get(file.slice(0,-5));
      return {customMetadata:{summary:JSON.stringify(object?.json().summary)}};
    }));
    return {objects,truncated:false};
  }
};
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY;
if (Boolean(supabaseUrl) !== Boolean(supabaseKey)) {
  throw new Error('Set both SUPABASE_URL and SUPABASE_SECRET_KEY.');
}

function createRemoteStore(url, key) {
  const origin = new URL(url);
  if (origin.protocol !== 'https:' || !origin.hostname.endsWith('.supabase.co')) {
    throw new Error('SUPABASE_URL must be the HTTPS Supabase project URL.');
  }
  const endpoint = new URL('/rest/v1/listing_records', origin);
  async function request(params, options = {}) {
    const target = new URL(endpoint);
    target.search = new URLSearchParams(params);
    const headers = {apikey:key,...options.headers};
    if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;
    const response = await fetch(target, {...options,headers,signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('Listing storage request failed (' + response.status + ').');
    return response;
  }
  return {
    async get(key) {
      const response = await request({select:'document',key:'eq.' + key,limit:'1'});
      const [row] = await response.json();
      return row ? {json:() => row.document} : null;
    },
    async put(key,body) {
      await request({on_conflict:'key'}, {
        method:'POST',
        headers:{'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},
        body:JSON.stringify({key,document:JSON.parse(body)})
      });
    },
    async list() {
      const objects = [];
      let lastKey;
      while (true) {
        const params = {select:'key,summary',order:'key.asc',limit:'100'};
        if (lastKey) params.key = 'gt.' + lastKey;
        const page = await (await request(params)).json();
        for (const row of page) objects.push({customMetadata:{summary:JSON.stringify(row.summary)}});
        if (page.length < 100) return {objects,truncated:false};
        lastKey = page.at(-1).key;
      }
    }
  };
}

const bucket = supabaseUrl ? createRemoteStore(supabaseUrl,supabaseKey) : disk;

const app = makeApp(
  await readFile(new URL('./index.html',import.meta.url),'utf8'),
  await readFile(new URL('./app.js',import.meta.url),'utf8')
);
const port = Number(process.env.PORT || 8787);
createServer(async (req,res) => {
  try {
    const options = {method:req.method,headers:req.headers};
    if (!['GET','HEAD'].includes(req.method)) Object.assign(options,{body:Readable.toWeb(req),duplex:'half'});
    const request = new Request('http://localhost' + req.url,options);
    const result = await app.fetch(request,{BUCKET:bucket,ADMIN_PASSWORD:password,NAVER_MAP_CLIENT_ID:process.env.NAVER_MAP_CLIENT_ID,KAKAO_MAP_APP_KEY:process.env.KAKAO_MAP_APP_KEY});
    res.writeHead(result.status,Object.fromEntries(result.headers));
    if (result.body) Readable.fromWeb(result.body).pipe(res);
    else res.end();
  } catch { res.writeHead(500).end(); }
}).listen(port,process.env.BIND_HOST || '127.0.0.1',() => console.log('http://127.0.0.1:' + port));
