import {register} from 'node:module';
register('./recovery-loader.mjs',import.meta.url);
await import('../../src/server/start.mjs');
