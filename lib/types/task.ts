/** 団体内タスク（tasks テーブル） */
export type TaskStatus = "todo" | "in_progress" | "in_review" | "on_hold" | "done";

export interface TaskRow {
  /** DBが更新時に加算。旧データを表示できても版のないまま更新はしない。 */
  pl_revision?: number;
  id: string;
  organization_id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  assignee_id: string | null;
  reviewer_id: string | null;
  created_by: string | null;
  category: string | null;
  due_date: string | null;
  /** 開始日。未設定（null）のタスクはガント/カレンダーでcreated_atを仮の開始日として表示する（編集不可の代用値） */
  start_date: string | null;
  /** 'weekly' | 'biweekly' | 'monthly' | null。tasks_recurrence_rule_check制約で3値+NULLのみ許可 */
  recurrence_rule: string | null;
  /** 年度アーカイブでarchive_organization_tasks RPCがセットする。nullなら現役タスク */
  archived_at: string | null;
  archive_label: string | null;
  /** DB に列がある場合のみ */
  created_at?: string;
  updated_at?: string;
}

/** タスクのチェックリスト項目（task_checklist_items テーブル） */
export interface ChecklistItemRow {
  id: string;
  task_id: string;
  organization_id: string;
  text: string;
  is_done: boolean;
  position: number;
  created_at?: string;
}

/** タスクの添付ファイル（task_attachments テーブル） */
export interface AttachmentRow {
  id: string;
  task_id: string;
  organization_id: string;
  uploaded_by: string | null;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  created_at?: string;
}

/** タスクへのコメント（task_comments テーブル。投稿後の編集・削除は無い） */
export interface CommentRow {
  id: string;
  task_id: string;
  organization_id: string;
  author_id: string | null;
  body: string;
  created_at?: string;
}
