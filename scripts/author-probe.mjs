import { authorSettings } from '../src/server/author-settings.mjs';
import { probeAuthor } from '../src/server/author-adapters.mjs';

try {
  const selections = process.argv.slice(2);
  const available = authorSettings().routes;
  const routes = selections.length ? selections : available.map(route => route.id);
  const results = await Promise.all(routes.map(async id => ({id,...await probeAuthor(id)})));
  console.log(JSON.stringify({scope:'offline_local_probe',probedAt:new Date().toISOString(),results},null,2));
} catch(error) {
  console.error(error.message);
  process.exitCode = 1;
}
