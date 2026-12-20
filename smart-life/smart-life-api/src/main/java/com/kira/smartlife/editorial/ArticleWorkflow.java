package com.kira.smartlife.editorial;

import com.kira.smartlife.common.DomainException;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * The §4.2 state diagram as data. Revision steps move one revision; article steps (unpublish, archive) move the
 * public lifecycle; restore copies an old revision into a new draft.
 */
public final class ArticleWorkflow {

  public enum Action {
    SUBMIT, REJECT, APPROVE, SCHEDULE, CANCEL_SCHEDULE, PUBLISH, UNPUBLISH, RESTORE, ARCHIVE;

    /** {@code cancel-schedule} → CANCEL_SCHEDULE; null when unknown. */
    public static Action fromPath(String path) {
      try {
        return valueOf(path.replace('-', '_').toUpperCase(java.util.Locale.ROOT));
      } catch (IllegalArgumentException e) {
        return null;
      }
    }
  }

  /** §4.3: every box must be ticked before approve. */
  public static final List<String> CHECKLIST = List.of("INTENT_SOURCES", "EXPERIENCE_RIGHTS", "SEO_PRICE",
      "DISCLOSURE_LINK", "USEFUL_WITHOUT_CTA");

  /** Revision state before → after, per revision action. */
  private static final Map<Action, Map<String, String>> REVISION = Map.of(
      Action.SUBMIT, Map.of("DRAFT", "IN_REVIEW"),
      Action.REJECT, Map.of("IN_REVIEW", "DRAFT"),
      Action.APPROVE, Map.of("IN_REVIEW", "APPROVED"),
      Action.SCHEDULE, Map.of("APPROVED", "SCHEDULED"),
      Action.CANCEL_SCHEDULE, Map.of("SCHEDULED", "APPROVED"),
      // PUBLISHED → PUBLISHED re-publishes the live revision after an unpublish (ArticleService refuses older ones).
      Action.PUBLISH, Map.of("APPROVED", "PUBLISHED", "SCHEDULED", "PUBLISHED", "PUBLISHED", "PUBLISHED"));

  /** Article state before → after, per article action. */
  private static final Map<Action, Map<String, String>> ARTICLE = Map.of(
      Action.UNPUBLISH, Map.of("PUBLISHED", "UNPUBLISHED"),
      Action.ARCHIVE, Map.of("UNPUBLISHED", "ARCHIVED"));

  private ArticleWorkflow() {}

  public static boolean movesArticle(Action a) {
    return ARTICLE.containsKey(a);
  }

  public static String nextRevisionState(Action a, String current) {
    String next = REVISION.getOrDefault(a, Map.of()).get(current);
    if (next == null) {
      if (a == Action.PUBLISH) {
        throw new DomainException(HttpStatus.CONFLICT, "REVISION_NOT_APPROVED", "Phiên bản này chưa được duyệt.");
      }
      throw invalid();
    }
    return next;
  }

  public static String nextArticleState(Action a, String current) {
    String next = ARTICLE.getOrDefault(a, Map.of()).get(current);
    if (next == null) {
      throw invalid();
    }
    return next;
  }

  private static DomainException invalid() {
    return new DomainException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
        "Không thể thực hiện thao tác này ở trạng thái hiện tại.");
  }
}
