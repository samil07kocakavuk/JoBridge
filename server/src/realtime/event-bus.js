const clientsByUser = new Map();

function frame(event, payload) {
  return `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export function addClient(userId, res) {
  if (!userId) return () => {};
  let set = clientsByUser.get(userId);
  if (!set) {
    set = new Set();
    clientsByUser.set(userId, set);
  }
  set.add(res);

  return () => {
    set.delete(res);
    if (!set.size) clientsByUser.delete(userId);
  };
}

export function publishToUser(userId, event, payload = {}) {
  const set = clientsByUser.get(userId);
  if (!set?.size) return 0;

  const message = frame(event, payload);
  let delivered = 0;
  for (const res of [...set]) {
    if (res.writableEnded || res.destroyed) {
      set.delete(res);
      continue;
    }
    try {
      res.write(message);
      delivered += 1;
    } catch {
      set.delete(res);
    }
  }
  if (!set.size) clientsByUser.delete(userId);
  return delivered;
}

export function connectionCount() {
  let total = 0;
  for (const set of clientsByUser.values()) total += set.size;
  return total;
}
