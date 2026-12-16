package com.youpi.observer;

import android.content.Context;
import android.content.SharedPreferences;

/** Everything the app remembers lives here, never in logs. */
final class Prefs {
    private static final String FILE = "youpi_observer";
    private final SharedPreferences sp;

    Prefs(Context c) {
        sp = c.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    String server() {
        return sp.getString("server", "https://youpi-pay.vercel.app");
    }

    void setServer(String v) {
        sp.edit().putString("server", v == null ? "" : v.trim()).apply();
    }

    String token() {
        return sp.getString("token", "");
    }

    void setToken(String v) {
        sp.edit().putString("token", v == null ? "" : v.trim()).apply();
    }

    String account() {
        return sp.getString("account", "");
    }

    void setAccount(String v) {
        sp.edit().putString("account", v == null ? "" : v).apply();
    }

    boolean paired() {
        return token().startsWith("yod_") && server().startsWith("http");
    }

    void noteSuccess(String summary) {
        sp.edit()
                .putString("last", "OK · " + summary)
                .putLong("lastAt", System.currentTimeMillis())
                .putInt("sent", sent() + 1)
                .apply();
    }

    void noteFailure(String summary) {
        sp.edit()
                .putString("last", "Failed · " + summary)
                .putLong("lastAt", System.currentTimeMillis())
                .apply();
    }

    String last() {
        return sp.getString("last", "No alerts sent yet.");
    }

    long lastAt() {
        return sp.getLong("lastAt", 0L);
    }

    int sent() {
        return sp.getInt("sent", 0);
    }

    void clearPairing() {
        sp.edit().remove("token").remove("account").apply();
    }
}
