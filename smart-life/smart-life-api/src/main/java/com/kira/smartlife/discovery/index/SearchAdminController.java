package com.kira.smartlife.discovery.index;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Runs reconciliation now: the first backfill after deploy, or a repair (spec §9.1).
 * ponytail: synchronous, fine at P0 size; make it a 202 job when a run takes more than a few seconds.
 */
@RestController
@RequestMapping("/api/v1/admin/search")
@PreAuthorize("hasRole('ADMIN')")
public class SearchAdminController {

  private final ReconciliationJob job;

  public SearchAdminController(ReconciliationJob job) {
    this.job = job;
  }

  @PostMapping("/reindex")
  ReconciliationJob.Report reindex() {
    return job.run();
  }
}
