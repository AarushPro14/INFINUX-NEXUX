import * as webpush from "web-push";
import { prisma } from "@/lib/prisma";

export type NotificationCategory = "MESSAGE" | "APPROVAL" | "UPDATE" | "GENERAL";

export async function createUserNotification(input: {
  userId: string; title: string; message: string; href?: string; category?: NotificationCategory; replyToId?: string;
}) {
  const category = input.category ?? "GENERAL";
  const { replyToId, ...notificationData } = input;
  const notification = await prisma.notification.create({ data: { ...notificationData, category } });
  await sendPushToUser(input.userId, {
    title: input.title,
    body: input.message,
    href: input.href ?? "/continue",
    category,
    notificationId: notification.id,
    replyToId,
  });
  return notification;
}

export async function createNotifications(userIds: string[], input: {
  title: string; message: string; href?: string; category?: NotificationCategory; replyToId?: string;
}) {
  const uniqueIds = [...new Set(userIds)];
  if (!uniqueIds.length) return;
  const category = input.category ?? "GENERAL";
  const { replyToId, ...notificationData } = input;
  await prisma.notification.createMany({ data: uniqueIds.map(userId => ({ userId, ...notificationData, category })) });
  await Promise.allSettled(uniqueIds.map(userId => sendPushToUser(userId, {
    title: input.title, body: input.message, href: input.href ?? "/continue", category, replyToId,
  })));
}

async function sendPushToUser(userId: string, payload: {
  title: string; body: string; href: string; category: NotificationCategory; notificationId?: string; replyToId?: string;
}) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return;
  const filter = payload.category === "MESSAGE" ? { messagesEnabled: true }
    : payload.category === "APPROVAL" ? { approvalsEnabled: true }
      : payload.category === "UPDATE" ? { updatesEnabled: true } : {};
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId, ...filter } });
  if (!subscriptions.length) return;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  await Promise.allSettled(subscriptions.map(async item => {
    const body = JSON.stringify({
      title: payload.title,
      body: item.showPreview ? payload.body : "Open NEXUX to view this notification.",
      href: payload.href,
      category: payload.category,
      notificationId: payload.notificationId,
      replyToId: payload.replyToId,
      actions: payload.category === "MESSAGE" ? [{ action: "reply", title: "Reply" }] : [],
    });
    try {
      await webpush.sendNotification({ endpoint: item.endpoint, keys: { p256dh: item.p256dh, auth: item.auth } }, body, { TTL: 60 * 60 * 24, urgency: "high" });
    } catch (error) {
      if (typeof error === "object" && error !== null && "statusCode" in error && ((error as { statusCode: number }).statusCode === 404 || (error as { statusCode: number }).statusCode === 410)) {
        await prisma.pushSubscription.deleteMany({ where: { id: item.id } });
      }
    }
  }));
}
