export {};

declare global {
  interface Window {
    WebToApk?: { setOneSignalUser?: (externalId: string) => boolean };
    NexuxNative?: { setOneSignalUser?: (externalId: string) => boolean; refreshWorkspaceWidget?: () => boolean };
  }
}
