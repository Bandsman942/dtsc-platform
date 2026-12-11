import { createHash } from "node:crypto";
import { PrismaClient, Prisma } from "@prisma/client";
import { contactDirectKey } from "../lib/collaboration-direct-identity.ts";

// Offline maintenance, never a deployed API. No bulk discovery or implicit write.
const options = process.argv.slice(2);
const option = name => options.find(arg => arg.startsWith(name + "="))?.slice(name.length + 1);
const requestId = option("--contact-request");
const sourceIds = [...new Set(options.filter(arg => arg.startsWith("--source=")).map(arg => arg.slice(9)))].sort();
const apply = options.includes("--apply");
if (!requestId || sourceIds.length < 1 || sourceIds.length > 5 || (apply && (!options.includes("--approve-private-history") || !option("--confirm")))) {
  throw Error("Explicit contact request and 1–5 source IDs required; --apply also requires --approve-private-history and --confirm=<dry-run digest>");
}
const prisma = new PrismaClient();
const samePair = (members, pair) => members.length === 2 && members.every(m => m.status === "ACTIVE") && JSON.stringify(members.map(m => m.userId).sort()) === JSON.stringify(pair);
try {
  const result = await prisma.$transaction(async tx => {
    const contact = await tx.collaborationContactRequest.findUniqueOrThrow({ where: { id: requestId } });
    if (contact.status !== "ACCEPTED" || !contact.respondedAt) throw Error("Accepted contact required");
    const pair = [contact.requesterId, contact.targetUserId].sort();
    if (pair[0] === pair[1]) throw Error("Invalid contact pair");
    if (await tx.user.count({ where: { id: { in: pair }, status: "ACTIVE" } }) !== 2) throw Error("Inactive contact");
    if (await tx.collaborationUserBlock.count({ where: { revokedAt: null, blockerId: { in: pair }, blockedId: { in: pair } } })) throw Error("Blocked pair");
    const key = contactDirectKey(...pair);
    const target = await tx.collaborationGroup.findUnique({ where: { directKey: key }, include: { members: true } });
    if (target && (target.groupType !== "DIRECT" || target.contextType !== "CONTACT_GLOBAL" || target.organizationId !== null || target.status !== "ACTIVE" || target.visibility !== "PRIVATE" || !samePair(target.members, pair))) throw Error("Canonical group is invalid");
    const groups = await tx.collaborationGroup.findMany({ where: { id: { in: sourceIds } }, include: { members: true }, orderBy: { id: "asc" } });
    if (groups.length !== sourceIds.length) throw Error("Missing source");
    const allMessages = [];
    for (const group of groups) {
      const expectedOldKey = createHash("sha256").update(group.contextType + ":" + (group.organizationId || "GLOBAL") + ":" + pair.join(":")).digest("hex");
      if (group.groupType !== "DIRECT" || group.contextType === "CONTACT_GLOBAL" || group.directKey !== expectedOldKey || group.status !== "ACTIVE" || group.visibility !== "PRIVATE" ||
          group.rulesJson !== null || group.meetingId || group.companyId || group.autoCreated || group.createdAt < contact.respondedAt || !samePair(group.members, pair) || !pair.includes(group.ownerId)) throw Error("Ambiguous source; preserve in original context");
      if (!await tx.collaborationGroupAuditLog.findFirst({where:{groupId:group.id,action:"direct.resolve",actorId:group.ownerId}})) throw Error("Missing resolver provenance");
      const where = { groupId: group.id };
      const memberIds = group.members.map(m => m.id);
      const dependencies = await Promise.all([
        tx.collaborationGroupInvitation.count({where}),tx.collaborationGroupCall.count({where}),tx.collaborationGroupCallEvent.count({where}),
        tx.collaborationGroupExperience.count({where}),tx.collaborationGroupStory.count({where}),tx.collaborationGroupPreference.count({where}),
        tx.collaborationMeetingLink.count({where}),tx.collaborationMeetingMinutesPublication.count({where}),tx.collaborationMessageAttachment.count({where}),
        tx.collaborationMessageReaction.count({where}),tx.collaborationMessageReport.count({where}),tx.collaborationModerationAction.count({where}),
        tx.collaborationSharedConversation.count({where}),tx.collaborationVoiceMessage.count({where}),tx.collaborationPrivateDraft.count({where:{memberId:{in:memberIds}}}),
        tx.collaborationPollVote.count({where:{memberId:{in:memberIds}}}),tx.cooMeeting.count({where:{collaborationGroupId:group.id}}),
      ]);
      if (dependencies.some(Boolean)) throw Error("Complex history requires separate reviewed migration");
      const messages = await tx.collaborationGroupMessage.findMany({where,select:{id:true,groupId:true,authorId:true,clientMessageId:true,messageType:true,sharedChatbotConversationId:true,replyToId:true,threadRootId:true,createdAt:true,updatedAt:true,deletedAt:true},orderBy:{id:"asc"},take:1001});
      if (messages.length > 1000 || messages.some(m => m.messageType !== "TEXT" || m.sharedChatbotConversationId || m.replyToId || m.threadRootId || m.deletedAt || !pair.includes(m.authorId) || m.createdAt < contact.respondedAt)) throw Error("Ambiguous or unbounded message history");
      const messageIds=messages.map(m=>m.id);
      if (await tx.collaborationMessageMention.count({where:{messageId:{in:messageIds}}})) throw Error("Mentioned history requires separate review");
      if (await tx.collaborationGroupMessageRead.count({where:{groupId:group.id,OR:[{messageId:{notIn:messageIds}},{userId:{notIn:pair}}]}})) throw Error("Invalid legacy read evidence");
      if (await tx.collaborationMessageDelivery.count({where:{groupId:group.id,OR:[{messageId:{notIn:messageIds}},{userId:{notIn:pair}}]}})) throw Error("Invalid legacy delivery evidence");
      allMessages.push(...messages);
    }
    if (allMessages.length > 2000) throw Error("Repair batch too large");
    const clients = new Set();
    for (const m of allMessages) if (m.clientMessageId) {
      const value = JSON.stringify([m.authorId, m.clientMessageId]);
      if (clients.has(value)) throw Error("Client message key collision");
      clients.add(value);
      if (target && await tx.collaborationGroupMessage.findFirst({where:{groupId:target.id,authorId:m.authorId,clientMessageId:m.clientMessageId},select:{id:true}})) throw Error("Canonical client message key collision");
    }
    const digest = createHash("sha256").update(JSON.stringify({requestId,contactUpdatedAt:contact.updatedAt,sourceIds,groups:groups.map(g=>({id:g.id,updatedAt:g.updatedAt,members:g.members.map(m=>({id:m.id,updatedAt:m.updatedAt,status:m.status})).sort((a,b)=>a.id.localeCompare(b.id))})),messages:allMessages.map(m=>({id:m.id,updatedAt:m.updatedAt})),targetId:target?.id||null,targetUpdatedAt:target?.updatedAt||null})).digest("hex");
    const plan = { mode: apply?"APPLY":"DRY_RUN", sourceCount:groups.length,messageCount:allMessages.length,canonicalExists:!!target,digest };
    if (!apply) return plan;
    if (option("--confirm") !== digest) throw Error("Dry-run digest changed; inspect again");
    const peer=await tx.user.findUniqueOrThrow({where:{id:contact.requesterId},select:{name:true}});
    const canonical=target || await tx.collaborationGroup.create({data:{name:peer.name,description:"Conversation directe",groupType:"DIRECT",contextType:"CONTACT_GLOBAL",organizationId:null,directKey:key,ownerId:contact.targetUserId,visibility:"PRIVATE",members:{create:[{userId:contact.targetUserId,role:"OWNER",status:"ACTIVE"},{userId:contact.requesterId,role:"MEMBER",status:"ACTIVE"}]}}});
    for (const source of groups) {
      const ids = allMessages.filter(m=>m.groupId===source.id).map(m=>m.id);
      // Archive first; no message IDs/content/timestamps or receipts are regenerated.
      const archived=await tx.collaborationGroup.updateMany({where:{id:source.id,status:"ACTIVE",updatedAt:source.updatedAt},data:{status:"ARCHIVED",archivedAt:new Date(),rulesJson:{contactDirectRepair:{canonicalGroupId:canonical.id,approvedDigest:digest}}}});
      if(archived.count!==1) throw Error("Source changed");
      for (const m of allMessages.filter(m=>m.groupId===source.id)) {
        const moved=await tx.collaborationGroupMessage.updateMany({where:{groupId:source.id,id:m.id,updatedAt:m.updatedAt},data:{groupId:canonical.id,updatedAt:m.updatedAt}});
        if(moved.count!==1) throw Error("Message changed during repair");
      }
      await tx.collaborationGroupMessageRead.updateMany({where:{groupId:source.id,messageId:{in:ids}},data:{groupId:canonical.id}});
      await tx.collaborationMessageDelivery.updateMany({where:{groupId:source.id,messageId:{in:ids}},data:{groupId:canonical.id}});
      await tx.collaborationGroupAuditLog.create({data:{groupId:source.id,action:"direct.contact.repair.archive",entityType:"CollaborationGroup",entityId:canonical.id}});
    }
    await tx.collaborationGroup.update({where:{id:canonical.id},data:{lastActivityAt:new Date()}});
    await tx.collaborationGroupAuditLog.create({data:{groupId:canonical.id,action:"direct.contact.repair",entityType:"CollaborationContactRequest",entityId:requestId}});
    return {...plan,canonicalGroupId:canonical.id};
  }, {isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000});
  console.log(JSON.stringify(result));
} finally { await prisma.$disconnect(); }
