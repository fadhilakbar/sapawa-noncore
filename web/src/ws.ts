import { getToken } from './api';

export type WsEvent = {
  event: string;
  data: any;
  ts: number;
};

type WsHandler = (ev: WsEvent) => void;

const listeners = new Set<WsHandler>();
let socket: WebSocket | null = null;
let reconnectTimer: number | null = null;

function connectWs() {
  const token = getToken();
  if (!token || listeners.size === 0) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);

  socket.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as WsEvent;
      for (const fn of listeners) fn(parsed);
    } catch {
    }
  };

  socket.onclose = () => {
    socket = null;
    if (listeners.size > 0 && reconnectTimer === null) {
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connectWs();
      }, 4000);
    }
  };
}

export function subscribeWs(fn: WsHandler): () => void {
  listeners.add(fn);
  connectWs();
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && socket) {
      socket.close();
      socket = null;
    }
  };
}
