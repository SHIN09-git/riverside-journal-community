import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { authorizeHost, hostAuthorMessage, hostBodyLimit, prepareHostAccess } from './host-author.mjs';
import { cp, mkdtemp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { authorRuntimeRevision, buildClient, buildDir, root } from '../../scripts/build.mjs';
import { parseLaunchAuthor, selectLaunchAuthor, snapshotAuthorSettings } from './author-settings.mjs';
import { register } from 'tsx/esm/api';
try {
  await selectLaunchAuthor(parseLaunchAuthor());
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
register();
const { observationBodyLimit } = await import('../contracts/observation.ts');
const { ObservationProtocolError, receiveSnapshotPage, restorePagedObservation } = await import('./observation-pages.mjs');
const { receiveMark } = await import('./continuity.mjs');
const { receiveActions, checkTransfer } = await import('./observations.mjs');
const { ZodError } = await import('zod');
const { runtimeDir, offersFor, activationReceipt, packageFile, marketSource, packCandidate, publishBuilt } =
  await import('./packages.mjs');
const { restoreJobs, hasActiveHostWork, journeyFor, startJourney, cancelJourney, controlGeneration, pauseJourney, resumeJourney, reconcileJourney, journeyEvent, directorFor, playerActivity, checkpointActivity, authorPageEvent, confirmOffer } =
  await import('./journeys.mjs');
const { authors, authorRoute, authorSettings, saveAuthorSettings, probeAuthor, checkConfiguredAuthor } = await import('./journey-agent.mjs');
const { instanceId, defaultPort, installImmutable } = await import('./local.mjs');

const host = '127.0.0.1';
const port = Number(process.env.RIVERSIDE_PORT || defaultPort);
const origin = 'http://' + host + ':' + port;
const { installationId, ensureClient }=await import('./installation.mjs');
let identity, active, installation, runtimeRevision, ready = false;
async function prepareGame() {
  const builds = path.join(runtimeDir, 'client');
  const identityFile = path.join(buildDir, 'build.json');
  try {
    identity = JSON.parse(await readFile(identityFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!identity || /^riverside-m[012]-[0-9a-f]{16}$/.test(identity.buildId)) {
    await buildClient();
    identity = JSON.parse(await readFile(identityFile, 'utf8'));
  }
  if (!/^riverside-m3-[0-9a-f]{16}$/.test(identity.buildId))
    throw Error('构建编号无效，请运行 npm run build。');
  active = path.join(builds, identity.buildId);
  await mkdir(builds, { recursive: true });
  installation=await installationId();
  await ensureClient(buildDir,active,identity.buildId);
  runtimeRevision = await authorRuntimeRevision();
  await restoreJobs(runtimeRevision);
  await prepareHostAccess(runtimeDir);
  ready = true;
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ogg': 'audio/ogg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};
async function sendMusic(file,req,res) {
  const {size}=await stat(file);
  const range=req.headers.range;
  let start=0,end=size-1;
  res.setHeader('Content-Type','audio/ogg');
  res.setHeader('Accept-Ranges','bytes');
  if(range) {
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(match && (match[1] || match[2])) {
      start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
      end=match[1] && match[2]?Math.min(end,Number(match[2])):end;
    }
    if(!match || !match[1] && !match[2] || start>end || start>=size) {
      res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return;
    }
    res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Content-Length',end-start+1);
  res.writeHead(range?206:200);
  if(req.method==='HEAD' || !size) return res.end();
  const stream=createReadStream(file,{start,end});
  res.once('close',()=>stream.destroy());
  stream.once('error',error=>res.destroy(error)).pipe(res);
}
const server = createServer(async (req, res) => {
  const end = (status, body = '') => {
    res.writeHead(status);
    res.end(body);
  };
  if (req.headers.host !== host + ':' + port || (req.headers.origin && req.headers.origin !== origin))
    return end(403);
  try {
    const url = new URL(req.url, origin),
      route = decodeURIComponent(url.pathname);
    if (route === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.setHeader('Content-Type', types['.json']);
      res.setHeader('Cache-Control', 'no-store');
      return end(ready ? 200 : 503, JSON.stringify({
        app: 'riverside-journal', instanceId, pid:process.pid, status: ready ? 'ok' : 'starting',
        installation, buildId: identity?.buildId, authorRuntimeRevision:runtimeRevision,
        trips:process.env.RIVERSIDE_TRIPS!=='off',
        stage: 'M3', agent: authorRoute().id, autonomy: process.env.RIVERSIDE_AUTONOMY !== 'off'
      }));
    }
    if (!ready) return end(503, '游戏正在准备。');
    if (route === '/api/music/village' && (req.method === 'HEAD' || req.method === 'GET')) {
      const file = path.join(root, 'local-music', 'village.ogg');
      res.setHeader('Cache-Control', 'no-cache');
      try { return await sendMusic(file,req,res); }
      catch (error) { if (error.code === 'ENOENT') return end(204); throw error; }
    }
    if (req.method === 'POST') {
      if (
        ![
          '/api/transfer/check',
          '/api/activations',
          '/api/offers/decision',
          '/api/play/author',
          '/api/play/host-author',
          '/api/author/settings',
          '/api/author/probe',
          '/api/journey/pause',
          '/api/journey/resume',
          '/api/journey/reconcile',
          '/api/deliveries/north-fair',
          '/api/deliveries/tide-granary',
          '/api/journey/start',
          '/api/journey/measure',
          '/api/journey/prepare',
          '/api/journey/leave',
          '/api/journey/event',
          '/api/journey/activity',
          '/api/journey/snapshot-page',
          '/api/journey/actions',
          '/api/journey/checkpoint-events',
          '/api/journey/cancel',
          '/api/journey/control'
        ].includes(route)
      )
        return end(404);
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return end(415);
      const observationRoute = ['/api/journey/activity','/api/journey/snapshot-page','/api/journey/actions','/api/journey/checkpoint-events'].includes(route);
      const hostRequest = route === '/api/play/host-author';
      if (hostRequest && !authorizeHost(req.headers['x-riverside-host'])) return end(403);
      const maxChars = hostRequest ? hostBodyLimit : observationRoute || route==='/api/transfer/check' ? observationBodyLimit : 4096;
      req.setEncoding('utf8');
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > maxChars) {
          res.setHeader('Connection','close');
          return end(413);
        }
      }
      try {
        const value = JSON.parse(body);
        if(route==='/api/transfer/check'){
          res.setHeader('Content-Type', types['.json']);
          return end(200,JSON.stringify(await checkTransfer(value)));
        }
        if (hostRequest) {
          let result = hostAuthorMessage(value);
          if (!result && value.action === 'next') {
            const launch = authorRoute().id === 'host' && snapshotAuthorSettings();
            if (!launch || launch.hostWorker !== value.worker) {
              if (!hasActiveHostWork(value.worker)) result = {released:true};
            } else if (launch.providerId !== value.host || (launch.model && launch.model !== value.model) ||
                (launch.explicitEffort && launch.explicitEffort !== value.effort)) {
              throw Error('请用启动时登记的工具、模型和档位领取这份路引。');
            }
          }
          res.setHeader('Cache-Control','no-store');
          res.setHeader('Content-Type',types['.json']);
          return result ? end(200,JSON.stringify(result)) : end(204);
        }
        if (route === '/api/play/author') {
          if (req.headers.origin) return end(403);
          if (authorRoute().id === 'mock' || value?.author?.route === 'mock' || process.env.RIVERSIDE_AUTONOMY === 'off')
            throw Error('这份服务尚未启用正式后台作者。');
          await selectLaunchAuthor(value?.author, config => {
            if (config.route !== 'host' && value.connectionFingerprint !== config.connectionFingerprint)
              throw Error('本次作者的连接配置与当前游戏进程不同。请等正在制作的地图完成，关闭原服务，再沿用原目录和端口启动。');
            return checkConfiguredAuthor(config);
          });
          return end(204);
        }
        if(route==='/api/author/settings' || route==='/api/author/probe') {
          const result=route.endsWith('/probe')?await probeAuthor(value.route):await saveAuthorSettings(value);
          res.setHeader('Content-Type',types['.json']);
          res.setHeader('Cache-Control','no-store');
          return end(200,JSON.stringify(result));
        }
        if (route.startsWith('/api/journey/')) {
          if (route.endsWith('/measure')) { await receiveMark(value);return end(204); }
          if (route.endsWith('/actions')) {
            const ack=await receiveActions(value);
            res.setHeader('Content-Type',types['.json']);
            return end(200,JSON.stringify(ack));
          }
          if (route.endsWith('/snapshot-page')) {
            res.setHeader('Content-Type',types['.json']);
            return end(200,JSON.stringify(receiveSnapshotPage(value)));
          }
          if (route.endsWith('/prepare') || route.endsWith('/leave')) {
            await authorPageEvent(value, route.endsWith('/leave'));
            return end(204);
          }
          if (route.endsWith('/checkpoint-events')) {
            const ack=await checkpointActivity(value);
            res.setHeader('Content-Type',types['.json']);
            return end(200,JSON.stringify(ack));
          }
          const response = route.endsWith('/activity')
            ? await playerActivity(value?.schemaVersion===3 ? restorePagedObservation(value) : value, identity.buildId)
            : route.endsWith('/start')
              ? await startJourney(value, identity.buildId)
              : route.endsWith('/event')
                ? await journeyEvent(value)
                : route.endsWith('/control') ? await controlGeneration(value)
                : route.endsWith('/pause') ? await pauseJourney(value)
                : route.endsWith('/resume') ? await resumeJourney(value)
                : route.endsWith('/reconcile') ? await reconcileJourney(value) : await cancelJourney(value);
          res.setHeader('Content-Type', types['.json']);
          res.setHeader('Cache-Control', 'no-store');
          return end(200, JSON.stringify(response));
        }
        if (route === '/api/offers/decision') {
          await confirmOffer(value);
          return end(204);
        }
        if (route === '/api/activations') {
          await activationReceipt(value);
          return end(204);
        }
        const built = await packCandidate(
          route.endsWith('tide-granary')
            ? path.join(path.dirname(marketSource), 'tide-granary')
            : marketSource,
          value,
          identity.buildId
        );
        res.setHeader('Content-Type', types['.json']);
        return end(200, JSON.stringify(await publishBuilt(built)));
      } catch (error) {
        if(observationRoute) {
          if(error instanceof ObservationProtocolError) return end(error.status,error.message);
          if(error instanceof ZodError || error instanceof SyntaxError) return end(400,error.message);
          console.error('观察同步暂时失败',error);
          return end(500,'观察同步暂时失败。');
        }
        return end(400, error.message);
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
    if(route==='/api/author/settings') {
      res.setHeader('Content-Type',types['.json']);
      res.setHeader('Cache-Control','no-store');
      return end(200,JSON.stringify(authorSettings()));
    }
    if (route === '/api/journey' || route === '/api/journey/director') {
      res.setHeader('Content-Type', types['.json']);
      res.setHeader('Cache-Control', 'no-store');
      const target={worldId:url.searchParams.get('worldId'),branchId:url.searchParams.get('branchId')};
      const status=route.endsWith('/director')?directorFor(target,url.searchParams.get('subject')):journeyFor(target);
      return end(200,JSON.stringify(status));
    }
    if (route === '/api/packages') {
      res.setHeader('Content-Type', types['.json']);
      res.setHeader('Cache-Control', 'no-store');
      try {
        return end(
          200,
          JSON.stringify(
            await offersFor({
              worldId: url.searchParams.get('worldId'),
              branchId: url.searchParams.get('branchId')
            }, url.searchParams.get('protocol') === '2')
          )
        );
      } catch {
        return end(400, '无效的世界或分支。');
      }
    }
    if (route.startsWith('/packages/')) {
      const match = /^\/packages\/([a-f0-9]{64})\/(.+)$/.exec(route);
      if (!match) return end(404);
      const file = await packageFile(match[1], match[2]);
      if (!file) return end(404);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Type', types[path.extname(match[2])] || 'text/plain; charset=utf-8');
      return end(200, req.method === 'HEAD' ? undefined : file);
    }
    const file = path.resolve(active, '.' + (route === '/' ? '/index.html' : route));
    if (!file.startsWith(active + path.sep)) return end(404);
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.setHeader(
      'Cache-Control',
      route.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
    );
    if(!(await stat(file)).isFile())return end(404);
    if(route==='/build.json')return end(200,req.method==='HEAD'?undefined:JSON.stringify({...identity,installation}));
    if(path.extname(file)==='.ogg') return await sendMusic(file,req,res);
    return end(200, req.method === 'HEAD' ? undefined : await readFile(file));
  } catch {
    return end(404);
  }
});
server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE' ? port + ' 端口已被占用。' : error.message
  );
  process.exitCode = 1;
});
process.once('exit', () => authors.closeAll());
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => { authors.closeAll(); server.close(); });
server.listen(port, host, async () => {
  try {
    await prepareGame();
    console.log('无名旅人拒绝终章  ' + origin + '  ' + identity.buildId);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    server.close();
  }
});
