import { NextResponse } from "next/server";
import { ensureBillingPlans } from "@/lib/billing";

export async function GET() {
  const plans = await ensureBillingPlans();
  return NextResponse.json({
    plans: plans.filter((plan) => plan.audience === "PERSONAL" || plan.audience === "BOTH").map((plan) => ({
      id: plan.id,
      name: plan.name,
      nameEn: plan.nameEn,
      slug: plan.slug,
      description: plan.description,
      descriptionEn: plan.descriptionEn,
      priceUsd: Number(plan.priceUsd),
      dailyMessageLimit: plan.dailyMessageLimit,
      dailyTokenLimit: plan.dailyTokenLimit,
      maxDocuments: plan.maxDocuments,
    })),
  });
}
