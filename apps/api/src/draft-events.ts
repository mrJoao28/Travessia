import type { Response } from "express";

type DraftEvent = { revision: number; updatedAt: string };
const subscribers = new Map<string, Set<Response>>();

export function subscribeDraft(id: string, response: Response) {
  const listeners = subscribers.get(id) ?? new Set<Response>();
  listeners.add(response);
  subscribers.set(id, listeners);
  response.write(": connected\n\n");
  return () => {
    listeners.delete(response);
    if (!listeners.size) subscribers.delete(id);
  };
}

export function publishDraft(id: string, event: DraftEvent) {
  const listeners = subscribers.get(id);
  if (!listeners) return;
  const payload = `event: draft\ndata: ${JSON.stringify(event)}\n\n`;
  for (const response of listeners) {
    try { response.write(payload); } catch { listeners.delete(response); }
  }
}

const materialSubscribers = new Map<string, Set<Response>>();
export function subscribeMaterial(versionId: string, response: Response) {
  const listeners = materialSubscribers.get(versionId) ?? new Set<Response>();
  listeners.add(response); materialSubscribers.set(versionId, listeners);
  response.write(": connected\\n\\n");
  return () => { listeners.delete(response); if (!listeners.size) materialSubscribers.delete(versionId); };
}
export function publishMaterial(versionId: string) {
  const listeners = materialSubscribers.get(versionId);
  if (!listeners) return;
  for (const response of listeners) { try { response.write("event: material\\ndata: {}\\n\\n"); } catch { listeners.delete(response); } }
}
