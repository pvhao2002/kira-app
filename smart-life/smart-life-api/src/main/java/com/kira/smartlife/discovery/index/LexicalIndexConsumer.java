package com.kira.smartlife.discovery.index;

import com.kira.smartlife.jobs.Consumer;
import com.kira.smartlife.jobs.OutboxEvent;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Keeps search_document in step with publishing (spec §8.2.4). It rereads the entity instead of trusting the event,
 * so redelivery and reordering are harmless. Offer, link and campaign events are not subscribed: prices never touch
 * a document (§8.2.5).
 */
@Component
public class LexicalIndexConsumer implements Consumer {

  private final SearchDocumentProjector projector;
  private final JdbcClient jdbc;

  public LexicalIndexConsumer(SearchDocumentProjector projector, JdbcClient jdbc) {
    this.projector = projector;
    this.jdbc = jdbc;
  }

  @Override
  public String name() {
    return "lexical-index";
  }

  @Override
  public Set<String> types() {
    return Set.of("PRODUCT_CHANGED", "CATEGORY_CHANGED", "COLLECTION_CHANGED",
        "ARTICLE_PUBLISHED", "ARTICLE_UNPUBLISHED", "ARTICLE_ARCHIVED");
  }

  @Override
  public void handle(OutboxEvent e) {
    switch (e.type()) {
      case "PRODUCT_CHANGED" -> projector.project(SearchDocumentProjector.PRODUCT, e.aggregateId());
      case "COLLECTION_CHANGED" -> projector.project(SearchDocumentProjector.COLLECTION, e.aggregateId());
      case "CATEGORY_CHANGED" -> // the category name is part of each product's text
          jdbc.sql("SELECT product_id FROM product_category WHERE category_id = ?").param(e.aggregateId())
              .query(Long.class).list()
              .forEach(p -> projector.project(SearchDocumentProjector.PRODUCT, p));
      default -> projector.project(SearchDocumentProjector.ARTICLE, e.aggregateId());
    }
  }
}
