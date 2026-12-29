import type { OrganizationMemberPermissions } from "./types/organizationMember";

export const NO_MEMBER_PERMISSIONS: OrganizationMemberPermissions = {
  can_edit_profile: false,
  can_manage_posts: false,
  can_manage_members: false,
  can_manage_applications: false,
  can_manage_finance: false,
};

export type InviteActor = {
  id: string;
  role: string;
  people: boolean;
  finance: boolean;
};

export type InviteGrant = OrganizationMemberPermissions & { role: string };

// The database also checks these rules for new and outstanding invitations.
export function mayGrant(actor: InviteActor, grant: InviteGrant) {
  if (!actor.people) return false;
  if (actor.role === "owner") return ["owner", "admin", "member"].includes(grant.role);
  if (grant.role !== "member") return false;
  if (actor.role === "admin") return !grant.can_manage_finance || actor.finance;
  return actor.role === "member" &&
    !grant.can_manage_members && !grant.can_manage_finance && !grant.can_edit_profile &&
    !grant.can_manage_posts && !grant.can_manage_applications;
}

export function mayUseInvitation(actor: InviteActor, invitation: InviteGrant & { invited_by: string }) {
  return mayGrant(actor, invitation) &&
    (actor.role !== "member" || actor.id === invitation.invited_by);
}

// Only a UUID is carried through sign-in, never an arbitrary redirect.
function uuid(value: string | null) {
  return value && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
    ? value : null;
}

export function inviteFromHash(hash: string) {
  return uuid(new URLSearchParams(hash.slice(1)).get("invite"));
}

export function invitationToken(value: string | null) {
  return uuid(value);
}

// Rebuild only known local destinations from validated identifiers.
export function clubEventReturnPath(search: string) {
  const next = new URLSearchParams(search).get("next");
  if (!next) return null;
  const parts=next.split("/");
  const id=uuid(parts[2]??null);
  if(id && parts[0]===""){
    if(parts.length===4 && parts[1]==="events" && parts[3]==="reserve") return `/events/${id}/reserve`;
    if(parts.length===3 && parts[1]==="organizations") return `/organizations/${id}`;
  }
  if (!next.startsWith("/club/events?")) return null;
  const params = new URLSearchParams(next.slice("/club/events?".length));
  const org = uuid(params.get("orgId"));
  const event = uuid(params.get("event"));
  return org && event ? `/club/events?orgId=${org}&event=${event}` : null;
}
