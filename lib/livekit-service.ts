import { createHmac, randomUUID } from "node:crypto";

type LiveKitTokenInput = {
  roomName: string;
  identity: string;
  name: string;
  canPublish?: boolean;
  canSubscribe?: boolean;
  ttlSeconds?: number;
  canPublishSources?: Array<"microphone" | "camera" | "screen_share" | "screen_share_audio">;
};

type LiveKitRoomInput = {
  groupId: string;
  meetingId?: string | null;
  callType: "AUDIO" | "VIDEO";
};

export function isLiveKitConfigured() {
  return Boolean(process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET && process.env.LIVEKIT_URL);
}

export function liveKitUrl() {
  return process.env.LIVEKIT_URL || "";
}

export function buildLiveKitRoomName({ groupId, meetingId, callType }: LiveKitRoomInput) {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  const meetingSegment = meetingId ? `meeting-${meetingId}` : "group";
  return `dtsc-${callType.toLowerCase()}-${groupId}-${meetingSegment}-${suffix}`.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 220);
}

export function generateLiveKitParticipantToken({
  roomName,
  identity,
  name,
  canPublish = true,
  canSubscribe = true,
  ttlSeconds = 60 * 60 * 2,
  canPublishSources,
}: LiveKitTokenInput) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret) {
    throw new Error("Les appels ne sont pas configurés pour cet environnement.");
  }

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: apiKey,
    sub: identity,
    name,
    iat: now,
    nbf: now,
    exp: now + ttlSeconds,
    video: {
      room: roomName,
      roomJoin: true,
      canPublish,
      canSubscribe,
      canPublishData: true,
      ...(canPublishSources ? {canPublishSources} : {}),
    },
  };

  return signJwt(payload, apiSecret);
}

function signJwt(payload: Record<string, unknown>, secret: string) {
  const header = { alg: "HS256", typ: "JWT" };
  const encodedHeader = base64Url(JSON.stringify(header));
  const encodedPayload = base64Url(JSON.stringify(payload));
  const signature = createHmac("sha256", secret).update(`${encodedHeader}.${encodedPayload}`).digest("base64url");
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

function base64Url(value: string) {
  return Buffer.from(value).toString("base64url");
}

/** Provider control is server-only, scoped to one ERP room. Cloud only:
 * self-hosted token revocation semantics are not equivalent. This adapter does
 * not enable ERP media or claim provider success without a successful response. */
export async function controlLiveKitMeetingRoom(
  command: { action: "REMOVE"; roomName: string; identity: string; cutoffSeconds: number } | { action: "DELETE"; roomName: string } | { action: "VERIFY_ABSENT"; roomName: string },
  transport: typeof fetch = fetch,
) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  let url: URL;
  try { url = new URL(process.env.LIVEKIT_URL || ""); } catch { throw new Error("MEETING_PROVIDER_UNAVAILABLE"); }
  if (!apiKey || !apiSecret || !["wss:", "https:"].includes(url.protocol) || !url.hostname.endsWith(".livekit.cloud") || url.username || url.password || url.port || (url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) throw new Error("MEETING_PROVIDER_UNAVAILABLE");
  if (!/^dtsc-(audio|video)-[a-zA-Z0-9_-]{1,209}$/.test(command.roomName)) throw new Error("MEETING_PROVIDER_INVALID_ROOM");
  const now = Math.floor(Date.now() / 1000);
  if (command.action === "REMOVE" && (!command.identity || command.identity.length > 160 || !Number.isSafeInteger(command.cutoffSeconds) || command.cutoffSeconds < now - 60 || command.cutoffSeconds > now + 60)) throw new Error("MEETING_PROVIDER_INVALID_REVOCATION");
  const method = command.action === "REMOVE" ? "RemoveParticipant" : command.action === "DELETE" ? "DeleteRoom" : "ListRooms";
  const token = signJwt({ iss: apiKey, iat: now, nbf: now, exp: now + 60, video: command.action === "REMOVE" ? { room: command.roomName, roomAdmin: true } : command.action === "DELETE" ? { room: command.roomName, roomCreate: true } : { roomList: true } }, apiSecret);
  const body = command.action === "REMOVE" ? { room: command.roomName, identity: command.identity, revoke_token_ts: String(command.cutoffSeconds) } : command.action === "DELETE" ? { room: command.roomName } : { names: [command.roomName] };
  let response: Response;
  try {
    response = await transport("https://" + url.hostname + "/twirp/livekit.RoomService/" + method, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) });
  } catch { throw new Error("MEETING_PROVIDER_CONTROL_FAILED"); }
  // A provider error is not evidence of removal, even a 404. The caller must
  // retain a pending revocation and retry/reconcile before certifying closure.
  if (!response.ok) throw new Error("MEETING_PROVIDER_CONTROL_FAILED");
  if(command.action==="VERIFY_ABSENT"){
    const result=await response.json().catch(()=>null) as {rooms?:unknown}|null;
    // Protobuf JSON can omit an empty repeated field. Reject malformed or
    // unexpected room data; absence requires a successful filtered query.
    if(!result||typeof result!=="object"||Array.isArray(result)||Object.keys(result).some(key=>key!=="rooms")||(result.rooms!==undefined&&!Array.isArray(result.rooms)))throw new Error("MEETING_PROVIDER_CONTROL_FAILED");
    if(Array.isArray(result.rooms)&&result.rooms.length!==0)throw new Error("MEETING_PROVIDER_ROOM_STILL_ACTIVE");
  }
  return { acknowledged: true as const };
}
