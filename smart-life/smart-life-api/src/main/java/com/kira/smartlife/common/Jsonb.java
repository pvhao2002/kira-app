package com.kira.smartlife.common;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import org.springframework.stereotype.Component;

/** jsonb columns travel as text: write with {@code ?::jsonb}, read the text back into a tree. */
@Component
public class Jsonb {

  private final ObjectMapper json;

  public Jsonb(ObjectMapper json) {
    this.json = json;
  }

  public String write(Object value) {
    try {
      // A body field sent as JSON null arrives as NullNode, not null: both mean "none", stored as {}.
      boolean none = value == null || value instanceof JsonNode n && n.isNull();
      return json.writeValueAsString(none ? JsonNodeFactory.instance.objectNode() : value);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException(e);
    }
  }

  public JsonNode read(String text) {
    try {
      return text == null ? null : json.readTree(text);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("Stored JSON is unreadable", e);
    }
  }
}
