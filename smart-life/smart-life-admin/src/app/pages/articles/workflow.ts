import {ArticleAction, ArticleState, Role, WorkflowState} from '../../core/api';

export interface WorkflowButton {action: ArticleAction; label: string; primary?: boolean; danger?: boolean;}

/**
 * The buttons the API would accept now, mirroring `ArticleWorkflow` (state machine) and `SecurityConfig` (submit is
 * EDITOR, every other action REVIEWER). The API still decides: a hidden button is only a nicer error.
 * Schedule has its own form, so it is listed for `canSchedule` but not drawn as a button.
 */
export function actionsFor(article: ArticleState, revision: WorkflowState, can: (role: Role) => boolean): WorkflowButton[] {
  if (article === 'ARCHIVED') return [];
  const out: WorkflowButton[] = [];
  if (revision === 'DRAFT' && can('EDITOR')) out.push({action: 'submit', label: 'Gửi duyệt', primary: true});
  if (!can('REVIEWER')) return out;

  if (revision === 'IN_REVIEW') {
    out.push({action: 'approve', label: 'Duyệt bài', primary: true}, {action: 'reject', label: 'Trả lại bản nháp'});
  }
  if (revision === 'APPROVED') {
    out.push({action: 'publish', label: 'Xuất bản ngay', primary: true}, {action: 'schedule', label: 'Hẹn giờ'});
  }
  if (revision === 'SCHEDULED') {
    out.push({action: 'publish', label: 'Xuất bản ngay', primary: true}, {action: 'cancel-schedule', label: 'Hủy hẹn giờ'});
  }
  // The live revision of an unpublished article can go back up as it is.
  if (revision === 'PUBLISHED' && article === 'UNPUBLISHED') out.push({action: 'publish', label: 'Xuất bản lại', primary: true});
  if (article === 'PUBLISHED') out.push({action: 'unpublish', label: 'Gỡ bài', danger: true});
  if (article === 'UNPUBLISHED') out.push({action: 'archive', label: 'Lưu trữ', danger: true});
  return out;
}
