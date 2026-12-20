package com.kira.smartlife.common;

/** CSV cells for files people open in spreadsheets (spec §5.3, Task 6.1 reports). */
public final class CsvExport {

  private CsvExport() {}

  /**
   * Neutralizes formula injection: a cell starting with {@code = + - @ TAB CR} gets a leading {@code '} so Excel and
   * Sheets show it as text. Then quotes the cell when it holds a separator, quote or line break.
   */
  public static String cell(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    String v = "=+-@\t\r".indexOf(value.charAt(0)) >= 0 ? "'" + value : value;
    if (v.indexOf(',') >= 0 || v.indexOf('"') >= 0 || v.indexOf('\n') >= 0 || v.indexOf('\r') >= 0) {
      return "\"" + v.replace("\"", "\"\"") + "\"";
    }
    return v;
  }
}
