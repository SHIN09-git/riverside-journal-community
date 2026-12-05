export class RuleWorker {
  private pending?: { id: string; resolve: (data: any) => void; reject: (e: Error) => void };
  closed = false;
  private tail: Promise<unknown> = Promise.resolve();
  evaluate(input: unknown, limit = 250) {
    const work = this.tail.then(() => this.request({ kind: 'evaluate', input }, limit));
    this.tail = work.catch(() => {});
    return work;
  }
  constructor(readonly worker: Worker) {
    this.worker.onmessage = ({ data }) => {
      if (data?.id !== this.pending?.id || !this.pending) return;
      if (data.error) this.pending.reject(Error(String(data.error).slice(0, 220)));
      else this.pending.resolve(data);
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.pending?.reject(Error('规则执行异常。'));
    };
    this.worker.onmessageerror = () => this.pending?.reject(Error('无法读取规则回复。'));
  }
  request(data: object, limit: number): Promise<any> {
    if (this.closed || this.pending) return Promise.reject(Error('规则当前无法接单。'));
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      let timer: number | undefined,
        remaining = limit,
        started = 0;
      const tick = () => {
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
          remaining -= performance.now() - started;
        }
        if (!document.hidden) {
          started = performance.now();
          timer = window.setTimeout(
            () => this.pending?.reject(Error('规则响应超时。')),
            Math.max(1, remaining)
          );
        }
      };
      const done = () => {
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', tick);
        this.pending = undefined;
      };
      this.pending = {
        id,
        resolve: (value) => {
          done();
          resolve(value);
        },
        reject: (error) => {
          done();
          this.close();
          reject(error);
        }
      };
      document.addEventListener('visibilitychange', tick);
      tick();
      try {
        this.worker.postMessage({ ...data, id });
      } catch {
        this.pending.reject(Error('规则请求发送失败。'));
      }
    });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.worker.terminate();
    this.pending?.reject(Error('规则已关闭。'));
  }
}
