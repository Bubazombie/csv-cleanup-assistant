import { analysisRoute } from "@/server/http/analysis-route";

/** Seconds, well below the platform's 300; equal to ROUTE_MAX_DURATION_SECONDS, which a test checks. */
export const maxDuration = 120;

export const POST = analysisRoute("derivations");
