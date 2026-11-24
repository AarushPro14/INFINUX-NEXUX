import { NextResponse } from "next/server";

const packageName = "com.aarushiinfotech.infinuxnexux";

export const dynamic = "force-dynamic";

function normalizeFingerprint(value: string): string | null {
  const compact = value.trim().replaceAll(":", "").replaceAll(" ", "");
  if (!/^[\da-fA-F]{64}$/.test(compact)) return null;
  return compact.match(/.{2}/g)!.join(":").toUpperCase();
}

export function GET() {
  const configured = process.env.ANDROID_SHA256_CERT_FINGERPRINTS;
  const fingerprints = configured
    ?.split(",")
    .map(normalizeFingerprint)
    .filter((fingerprint): fingerprint is string => fingerprint !== null);

  if (!fingerprints?.length) {
    return NextResponse.json(
      { error: "Android signing fingerprints are not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ],
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
