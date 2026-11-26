import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import HomePage from "@/components/home-page";
import { authOptions } from "@/lib/auth";
import { hasEntryAccess } from "@/lib/gate";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await getServerSession(authOptions);

  if (session?.user?.id) {
    redirect((await hasEntryAccess()) ? "/continue" : "/enter");
  }

  return <HomePage />;
}
