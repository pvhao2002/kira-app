package com.kira.smartlife.affiliate.csv;

import java.util.ArrayList;
import java.util.List;

/** Minimal RFC 4180 reader: comma separator, double-quoted fields with "" escapes, CRLF or LF line ends. */
final class CsvReader {

  private CsvReader() {}

  /** All records, or {@code null} when a quoted field is never closed or a quote sits mid-field. */
  static List<List<String>> read(String text) {
    List<List<String>> records = new ArrayList<>();
    List<String> record = new ArrayList<>();
    StringBuilder field = new StringBuilder();
    boolean quoted = false;
    boolean afterQuote = false;
    int i = 0;
    while (i < text.length()) {
      char c = text.charAt(i++);
      if (quoted) {
        if (c == '"' && i < text.length() && text.charAt(i) == '"') {
          field.append('"');
          i++;
        } else if (c == '"') {
          quoted = false;
          afterQuote = true;
        } else {
          field.append(c);
        }
      } else if (c == ',' || c == '\n' || c == '\r') {
        record.add(field.toString());
        field.setLength(0);
        afterQuote = false;
        if (c != ',') {
          if (c == '\r' && i < text.length() && text.charAt(i) == '\n') {
            i++;
          }
          records.add(record);
          record = new ArrayList<>();
        }
      } else if (c == '"' && field.isEmpty() && !afterQuote) {
        quoted = true;
      } else if (c == '"' || afterQuote) {
        return null;
      } else {
        field.append(c);
      }
    }
    if (quoted) {
      return null;
    }
    if (!field.isEmpty() || !record.isEmpty() || afterQuote) {
      record.add(field.toString());
      records.add(record);
    }
    return records;
  }
}
