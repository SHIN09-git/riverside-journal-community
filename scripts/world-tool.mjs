// One JSON input on stdin; one JSON response. No eval, subprocesses, model,
// player storage or arbitrary file paths. A returned sandbox is never a ticket
// to publish into a live world: the browser rechecks the order and every edge.
import {z} from 'zod';
import {tool} from '../src/world/next/tools.ts';
import {migrate,restore,express} from '../src/world/next/book.ts';
import {orderSchema} from '../src/world/next/contract.ts';
const packet=z.strictObject({book:z.unknown().optional(),wish:z.string().optional(),calls:z.array(z.strictObject({
  op:z.string().max(32),value:z.unknown().optional()})).min(1).max(24)});
try {
  let input='';
  process.stdin.setEncoding('utf8');
  for await(const chunk of process.stdin){input+=chunk;if(input.length>2_000_000)throw Error('单份交稿过大');}
  const data=packet.parse(JSON.parse(input));
  const b=data.book?await restore(data.book):migrate({worldId:'local',branchId:'sandbox'});
  if(data.wish)await express(b,data.wish);
  const results=[];
  for(const {op,value} of data.calls){
    const reply=await tool(b,op,value);
    results.push({op,reply,bytes:Buffer.byteLength(JSON.stringify(reply??null))});
  }
  console.log(JSON.stringify({results,book:b}));
} catch(error) {
  console.log(JSON.stringify({error:String(error.message).slice(0,400),field:error.path,trace:error.trace}));process.exitCode=1;
}
