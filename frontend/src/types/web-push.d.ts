declare module "web-push" {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
  export function setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  export function sendNotification(subscription: PushSubscription, payload?: string, options?: { TTL?: number; urgency?: "very-low" | "low" | "normal" | "high" }): Promise<unknown>;
  export class WebPushError extends Error { statusCode: number; }
}
