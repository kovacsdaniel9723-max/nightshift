import { HomeClient } from "./home-client";
import { isSampleData } from "@/lib/sample-flag";

export const dynamic = "force-dynamic";

export default function Page() {
  return <HomeClient sample={isSampleData()} />;
}
