// An explicit request identity wins over a retry link. A legacy retry can inherit one
// unambiguous identity, including when its parent arrives in a later snapshot.
export function groupRequestJobs(jobs) {
  const byId=new Map(jobs.map(job=>[job.jobId,job]));
  const links=new Map(jobs.map(job=>[job.jobId,[]]));
  for(const job of jobs) {
    const parent=job.previousJobId ?? job.retryOfJobId;
    if(!byId.has(parent) || parent===job.jobId) continue;
    links.get(job.jobId).push(parent);
    links.get(parent).push(job.jobId);
  }
  const assigned=new Map();
  for(const job of jobs) if(job.requestId) assigned.set(job.jobId,{requestId:job.requestId,identity:'request_id'});
  for(const job of jobs) {
    if(assigned.has(job.jobId)) continue;
    const component=new Set([job.jobId]), adjacent=new Set();
    for(const id of component) for(const other of links.get(id)) {
      const requestId=byId.get(other).requestId;
      if(requestId) adjacent.add(requestId);
      else component.add(other);
    }
    const requestId=adjacent.size===1 ? adjacent.values().next().value : null;
    const lineageJobId=requestId ? null : [...component].sort()[0];
    const identity=requestId ? 'request_id' : adjacent.size===0 && component.size>1 ? 'retry_link' : 'unknown';
    for(const id of component) assigned.set(id,{requestId,lineageJobId,identity});
  }
  const groups=new Map();
  for(const job of jobs) {
    const link=assigned.get(job.jobId);
    const key=link.requestId ? 'request:'+link.requestId : 'lineage:'+link.lineageJobId;
    if(!groups.has(key)) groups.set(key,{...link,jobs:[]});
    groups.get(key).jobs.push(job);
  }
  return [...groups.values()];
}
