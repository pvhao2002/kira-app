package kira.datamanager.event;

import java.util.List;
import java.util.Map;

/** Everything stored for one match except the odds timeline. The maps hold the table columns by their database name. */
public record EventDetailResponse(
        EventHistoryRowResponse event,
        Map<String, Object> result,
        List<Map<String, Object>> incidents,
        List<Map<String, Object>> issues,
        List<Map<String, Object>> failures
) {
}
