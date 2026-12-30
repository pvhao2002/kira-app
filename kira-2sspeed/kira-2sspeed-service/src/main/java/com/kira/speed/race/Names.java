package com.kira.speed.race;

import java.text.Normalizer;
import java.util.regex.Pattern;

/** Player names as everyone else will see them. Same rules as {@code cleanName} in the client. */
public final class Names {
    private static final int MAX_GRAPHEMES = 16;
    private static final int MAX_CHARS = 48;
    private static final Pattern SPACE = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);
    /** Control, bidi and other invisible characters, except the joiners emoji are made with. */
    private static final Pattern INVISIBLE = Pattern.compile("[\\p{C}&&[^\\u200c\\u200d]]");
    private static final Pattern JOINER = Pattern.compile("[\\u200c\\u200d]");
    private static final Pattern GRAPHEME = Pattern.compile("\\X");

    private Names() {
    }

    /** The cleaned name, or null when nothing usable is left. */
    public static String clean(String raw) {
        if (raw == null || raw.length() > 256) return null;
        String name = SPACE.matcher(Normalizer.normalize(raw, Normalizer.Form.NFC)).replaceAll(" ");
        name = INVISIBLE.matcher(name).replaceAll("").strip();
        if (name.length() > MAX_CHARS || JOINER.matcher(name).replaceAll("").isEmpty()) return null;
        return GRAPHEME.matcher(name).results().count() <= MAX_GRAPHEMES ? name : null;
    }
}
