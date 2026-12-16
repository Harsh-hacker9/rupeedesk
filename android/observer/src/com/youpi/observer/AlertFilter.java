package com.youpi.observer;

/**
 * Cheap on-device filter so the app only talks to the server for text that
 * could be a bank credit. The server still does the real parsing and matching.
 */
final class AlertFilter {
    static boolean isPayment(String raw) {
        if (raw == null) return false;
        String s = raw.replaceAll("[ \\t\\r\\n]+", " ").trim();
        if (s.length() < 12 || s.length() > 1000) return false;
        String l = s.toLowerCase();
        boolean money = l.contains("rs") || l.contains("inr") || s.contains("₹");
        boolean credit = l.contains("credited") || l.contains("received") || l.contains("credit of")
                || l.contains("deposited");
        boolean debitOnly = (l.contains("debited") || l.contains("withdrawn")) && !l.contains("credited");
        return money && credit && !debitOnly;
    }

    private AlertFilter() {}
}
