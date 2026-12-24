export type OrganizationMemberRole = "owner" | "admin" | "member";

export type OrganizationMemberPermissions = {
  can_edit_profile: boolean;
  can_manage_posts: boolean;
  can_manage_members: boolean;
  can_manage_applications: boolean;
  can_manage_finance: boolean;
};

export type OrganizationMemberRow = {
  id: string;
  user_id: string;
  role: string;
  title: string | null;
} & OrganizationMemberPermissions;

