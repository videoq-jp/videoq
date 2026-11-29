import { parentPort, workerData } from 'node:worker_threads';
import { createRendererServer } from './rsc-node-server.mjs';
const server = await createRendererServer(workerData);
server.listen(0, '127.0.0.1', () => parentPort.postMessage(`http://127.0.0.1:${server.address().port}`));
