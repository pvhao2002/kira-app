package com.kira.smartlife.common;

import java.util.List;

/** List response: {@code page} starts at 0, {@code size} defaults to 20 and is at most 100 (spec §9.1). */
public record PageDto<T>(List<T> items, int page, int size) {}
