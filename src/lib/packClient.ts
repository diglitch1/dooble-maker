import type { Placement } from './packer';
import type { PackMessage, PackTask } from './pack.worker';

/**
 * Runs packing in a background worker so the page stays responsive.
 * Starting a new run cancels the previous one.
 */
export class PackClient {
  private worker: Worker | null = null;

  run(tasks: PackTask[], onResult: (key: string, placements: Placement[]) => void): Promise<void> {
    this.cancel();
    if (tasks.length === 0) return Promise.resolve();
    const worker = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    return new Promise((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<PackMessage>) => {
        if ('done' in e.data) {
          worker.terminate();
          if (this.worker === worker) this.worker = null;
          resolve();
        } else onResult(e.data.key, e.data.placements);
      };
      worker.onerror = (e) => {
        worker.terminate();
        if (this.worker === worker) this.worker = null;
        reject(new Error(e.message || 'Layout worker failed'));
      };
      worker.postMessage(tasks);
    });
  }

  cancel() {
    this.worker?.terminate();
    this.worker = null;
  }
}
