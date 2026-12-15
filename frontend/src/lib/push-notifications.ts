import * as webpush from "web-push";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";

export type NotificationCategory = "MESSAGE" | "APPROVAL" | "UPDATE" | "GENERAL";

export async function createUserNotification(input: {
  userId: string; title: string; message: string; href?: string; category?: NotificationCategory; replyToId?: string; workMessageId?: string;
}) {
  const category = input.category ?? "GENERAL";
  const { replyToId, workMessageId, ...notificationData } = input;
  const notification = await prisma.notification.create({ data: { ...notificationData, category, workMessageId } });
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
  title: string; message: string; href?: string; category?: NotificationCategory; replyToId?: string; workMessageId?: string;
}) {
  const uniqueIds = [...new Set(userIds)];
  if (!uniqueIds.length) return;
  const category = input.category ?? "GENERAL";
  const notifications = await Promise.all(uniqueIds.map(userId =>
    prisma.notification.create({
      data: {
        userId,
        title: input.title,
        message: input.message,
        href: input.href ?? "/continue",
        category,
        workMessageId: input.workMessageId,
      },
    }),
  ));
  after(async () => {
    await Promise.allSettled(notifications.map(notification => sendPushToUser(notification.userId, {
      title: input.title,
      body: input.message,
      href: input.href ?? "/continue",
      category,
      notificationId: notification.id,
      replyToId: input.replyToId,
    })));
  });
}

async function sendPushToUser(userId: string, payload: {
  title: string; body: string; href: string; category: NotificationCategory; notificationId?: string; replyToId?: string;
}) {
  const deliveries: Promise<unknown>[] = [sendOneSignalPush(userId, payload)];
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (publicKey && privateKey && subject) {
    const filter = payload.category === "MESSAGE" ? { messagesEnabled: true }
      : payload.category === "APPROVAL" ? { approvalsEnabled: true }
        : payload.category === "UPDATE" ? { updatesEnabled: true } : {};
    const subscriptions = await prisma.pushSubscription.findMany({ where: { userId, ...filter } });
    if (subscriptions.length) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      const quickReplies = payload.category === "MESSAGE" && payload.replyToId
        ? (await prisma.workQuickReply.findUnique({ where: { userId }, select: { replies: true } }))?.replies.slice(0, 2) ?? []
        : [];
      deliveries.push(...subscriptions.map(async item => {
        const body = JSON.stringify({
          title: payload.title,
          body: item.showPreview ? payload.body : "Open NEXUX to view this notification.",
          href: payload.href,
          category: payload.category,
          notificationId: payload.notificationId,
          replyToId: payload.replyToId,
          quickReplies,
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
  }
  await Promise.allSettled(deliveries);
}

async function sendOneSignalPush(userId: string, payload: {
  title: string; body: string; href: string; category: NotificationCategory; notificationId?: string; replyToId?: string;
}) {
  const appId = process.env.ONESIGNAL_APP_ID;
  const restApiKey = process.env.ONESIGNAL_REST_API_KEY;
  if (!appId || !restApiKey) return;
  const baseUrl = process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? "https://infinux-nexux.vercel.app";
  const target = new URL(payload.href, baseUrl).toString();
  const replyDestination = new URL(payload.href, baseUrl);
  if (payload.category === "MESSAGE" && payload.replyToId) {
    replyDestination.searchParams.set("replyTo", payload.replyToId);
    replyDestination.searchParams.set("reply", "1");
  }
  const replyUrl = replyDestination.toString();
  try {
    const response = await fetch("https://api.onesignal.com/notifications?c=push", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Key ${restApiKey}` },
      body: JSON.stringify({
        app_id: appId,
        include_aliases: { external_id: [userId] },
        target_channel: "push",
        headings: { en: payload.title },
        contents: { en: payload.body },
        url: replyUrl,
        data: { category: payload.category, notificationId: payload.notificationId, replyToId: payload.replyToId, url: target },
        ...(payload.category === "MESSAGE" ? { buttons: [{ id: `reply-${payload.replyToId ?? payload.notificationId}`, text: "Reply" }] } : {}),
      }),
    });
    if (!response.ok) console.error(`OneSignal push delivery failed with status ${response.status}.`);
  } catch {
    console.error("OneSignal push delivery could not reach the service.");
  }
}
