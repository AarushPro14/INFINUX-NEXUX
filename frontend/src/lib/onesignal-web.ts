export type OneSignalWebClient = {
  init(options: { appId: string; serviceWorkerPath: string; serviceWorkerParam: { scope: string }; notifyButton: { enable: boolean } }): Promise<void>;
  login(externalId: string): Promise<void>;
  Notifications: { requestPermission(): Promise<void> };
  User: { PushSubscription: { optedIn: boolean } };
};

declare global {
  interface Window {
    OneSignalDeferred?: Array<(oneSignal: OneSignalWebClient) => void | Promise<void>>;
  }
}

let oneSignalPromise: Promise<OneSignalWebClient> | null = null;

export function initializeOneSignalWeb(appId: string) {
  if (typeof window === "undefined") return Promise.reject(new Error("OneSignal is only available in a browser."));
  if (oneSignalPromise) return oneSignalPromise;

  oneSignalPromise = new Promise<OneSignalWebClient>((resolve, reject) => {
    const queue = window.OneSignalDeferred ?? [];
    window.OneSignalDeferred = queue;
    queue.push(async oneSignal => {
      try {
        await oneSignal.init({
          appId,
          serviceWorkerPath: "onesignal/OneSignalSDKWorker.js",
          serviceWorkerParam: { scope: "/onesignal/" },
          notifyButton: { enable: false },
        });
        resolve(oneSignal);
      } catch (error) {
        oneSignalPromise = null;
        reject(error);
      }
    });

    if (!document.querySelector('script[data-onesignal-web-sdk="true"]')) {
      const script = document.createElement("script");
      script.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
      script.defer = true;
      script.dataset.onesignalWebSdk = "true";
      script.onerror = () => {
        oneSignalPromise = null;
        reject(new Error("Could not load OneSignal browser notifications."));
      };
      document.head.appendChild(script);
    }
  });

  return oneSignalPromise;
}
