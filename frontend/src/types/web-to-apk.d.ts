export {};

declare global {
  interface Window {
    WebToApk?: { setOneSignalUser?: (externalId: string) => boolean };
  }
}
