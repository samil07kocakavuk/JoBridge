import { getToken } from './api/client';

const subscribers = new Set();
let controller = null;
let activeReader = null;
let running = false;
let generation = 0;
let retryTimer = null;
let retryResolve = null;

function cancelRetryWait() {
  if (retryTimer) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (retryResolve) {
    const resolve = retryResolve;
    retryResolve = null;
    resolve();
  }
}

export function subscribeRealtime(handler) {
  subscribers.add(handler);
  return () => subscribers.delete(handler);
}

function emit(event, data) {
  for (const handler of [...subscribers]) {
    try {
      handler({ event, data });
    } catch {
      // A subscriber must not break the stream for others.
    }
  }
}

function parseBlock(block) {
  let event = 'message';
  const data = [];
  for (const rawLine of block.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(':')) continue;
    if (rawLine.startsWith('event:')) event = rawLine.slice(6).trim();
    else if (rawLine.startsWith('data:')) data.push(rawLine.slice(5).trimStart());
  }
  if (!data.length) return;
  try {
    emit(event, JSON.parse(data.join('\n')));
  } catch {
    emit(event, { raw: data.join('\n') });
  }
}

async function consume(gen) {
  const token = getToken();
  if (!token) return;

  controller = new AbortController();
  const response = await fetch('/api/events/stream', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'text/event-stream'
    },
    signal: controller.signal
  });

  if (response.status === 401) {
    running = false;
    return;
  }
  if (!response.ok || !response.body) {
    throw new Error(`Event stream HTTP ${response.status}`);
  }

  const reader = response.body.getReader();
  activeReader = reader;
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (running && gen === generation) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) parseBlock(block);
    }
  } finally {
    if (activeReader === reader) activeReader = null;
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors on closed or aborted streams.
    }
  }
}

async function loop(gen) {
  while (running && gen === generation) {
    try {
      await consume(gen);
    } catch (error) {
      if (!running || gen !== generation || error?.name === 'AbortError') return;
    }

    if (!running || gen !== generation) return;
    await new Promise((resolve) => {
      retryResolve = () => {
        retryResolve = null;
        retryTimer = null;
        resolve();
      };
      retryTimer = window.setTimeout(retryResolve, 3000);
    });
  }
}

export function startRealtime() {
  if (running) return;
  running = true;
  generation += 1;
  void loop(generation);
}

export function stopRealtime() {
  running = false;
  generation += 1;
  cancelRetryWait();
  const reader = activeReader;
  activeReader = null;
  if (reader) {
    reader.cancel().catch(() => {});
  }
  controller?.abort();
  controller = null;
}
