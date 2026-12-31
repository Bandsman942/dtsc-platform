import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";

export const ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID = DTSC_INTERNAL_ORGANIZATION_ID;
export const ADMIN_BROADCAST_EMAIL_PAYLOAD_EVENT_TYPE = "PLATFORM_ADMIN_BROADCAST_EMAIL_PAYLOAD";
export const ADMIN_BROADCAST_EMAIL_DELIVERY_EVENT_TYPE = "PLATFORM_ADMIN_BROADCAST_EMAIL_DELIVERY";
export const ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE = "AdminBroadcastEmailPayload";
export const ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE = "AdminBroadcastEmailDelivery";

/** How long a failed e-mail keeps its addresses, so that it can be sent again from the Console. */
export const FAILED_BROADCAST_CONTENT_DAYS = 7;

export const ADMIN_BROADCAST_EMAIL_QUEUE_LIMITS = {
  workerBatchSize: 50,
  workerConcurrency: 5,
  workerLeaseSeconds: 120,
  maxAttempts: 5,
  maxBackoffSeconds: 600,
} as const;

/** Zoho Mail refuses an e-mail with more than 100 outside addresses on a free account, 150 on a paid one, DTSC's own included. */
export const BROADCAST_GROUP_SIZE = 90;

export type BroadcastKind = "BROADCAST" | "NEWSLETTER";

/** Whether the queue empties by itself. In Production the owner turns it on (docs/WORKFLOW_RUNTIME_RECOVERY.md). */
export const broadcastDispatchActive = () => process.env.VERCEL_ENV !== "production" || process.env.ADMIN_BROADCAST_EMAIL_CRON_ENABLED === "true";
