import type { Metadata } from "next";
import {
  CampaignPage,
  campaignMetadata,
  type CampaignPageProps,
} from "@/components/site/campaign/campaign-page";

export const dynamic = "force-dynamic";

export function generateMetadata({ params }: Pick<CampaignPageProps, "params">): Promise<Metadata> {
  return campaignMetadata("black_friday", params);
}

export default function BlackFridayPage(props: CampaignPageProps) {
  return CampaignPage({ theme: "black_friday", ...props });
}
