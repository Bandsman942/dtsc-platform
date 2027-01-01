import { partnerNotFound } from "@/lib/partner-api/request";

// Partner API v1 (#1537, lot 2): an unknown address answers problem+json, never an HTML page.
export const dynamic = "force-dynamic";

const notFound = () => partnerNotFound();
export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE };
