import { DurableObject } from 'cloudflare:workers';
import type { QueueMsg } from '../shared/protocol.ts';
import { PING, PONG } from '../shared/protocol.ts';
import { CLOSE, answerClose, upgradeResponse } from './env.ts';
import type { Env } from './env.ts';
import { randomCode } from './validate.ts';

/** `n` = place in line. `matched` is set before any await, so one socket can never be paired twice. */
interface Waiting { n: number; at: number; matched: boolean }

/** Clients ping every 25 s; browsers slow background tabs to one timer a minute. Silent for longer = dead. */
const SILENT_MS = 100_000;
const MAX_WAITING = 500;

/** The single global queue. All state lives in socket attachments, so it hibernates for free and writes no rows. */
export class Lobby extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  async fetch(_request: Request): Promise<Response> {
    const line = this.line();
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    if (line.length >= MAX_WAITING) {
      server.accept();
      server.close(CLOSE.retry, 'queue is full');
      return upgradeResponse(client);
    }
    this.ctx.acceptWebSocket(server);
    const last = line.length ? line[line.length - 1].info.n : 0;
    server.serializeAttachment({ n: last + 1, at: Date.now(), matched: false } satisfies Waiting);
    this.announce();
    await this.pairUp();
    return upgradeResponse(client);
  }

  /** Live, unmatched sockets, longest wait first. Drops the ones that stopped pinging. */
  private line(except?: WebSocket): { ws: WebSocket; info: Waiting }[] {
    const now = Date.now();
    const out: { ws: WebSocket; info: Waiting }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      const info = ws.deserializeAttachment() as Waiting | null;
      if (!info || info.matched) continue;
      const seen = Math.max(info.at, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      if (now - seen > SILENT_MS) { ws.close(CLOSE.retry, 'connection went silent'); continue; }
      out.push({ ws, info });
    }
    return out.sort((a, b) => a.info.n - b.info.n);
  }

  private async pairUp(): Promise<void> {
    const line = this.line();
    const jobs: Promise<void>[] = [];
    for (let i = 0; i + 1 < line.length; i += 2) {
      const two = [line[i], line[i + 1]];
      for (const { ws, info } of two) ws.serializeAttachment({ ...info, matched: true } satisfies Waiting);
      jobs.push(this.openRoom(two.map((w) => w.ws)));
    }
    await Promise.all(jobs);
  }

  private async openRoom(sockets: WebSocket[]): Promise<void> {
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = randomCode();
        if (!await this.env.MATCH.get(this.env.MATCH.idFromName(code)).create(code, 'stranger')) continue;
        for (const ws of sockets) { this.send(ws, { type: 'matched', code }); ws.close(CLOSE.normal, 'matched'); }
        return;
      }
    } catch (e) {
      console.error('pairing failed', e instanceof Error ? e.message : 'unknown');
    }
    for (const ws of sockets) ws.close(CLOSE.retry, 'matchmaking failed, reconnect');
  }

  private announce(except?: WebSocket): void {
    const line = this.line(except);
    for (const { ws } of line) this.send(ws, { type: 'queued', waiting: line.length });
  }

  private send(ws: WebSocket, msg: QueueMsg): void {
    try { ws.send(JSON.stringify(msg)); } catch { /* it just closed; its close event follows */ }
  }

  webSocketMessage(ws: WebSocket): void {
    ws.close(CLOSE.policy, 'nothing but ping is expected here');
  }
  webSocketClose(ws: WebSocket, code: number): void { this.gone(ws); answerClose(ws, code); }
  webSocketError(ws: WebSocket): void { this.gone(ws); }
  private gone(ws: WebSocket): void {
    const info = ws.deserializeAttachment() as Waiting | null;
    if (info && !info.matched) this.announce(ws);
  }
}
