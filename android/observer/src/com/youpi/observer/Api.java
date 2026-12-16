package com.youpi.observer;

import android.content.Context;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Thin client for the RupeeDesk observer endpoints. No third-party libraries. */
final class Api {
    static final class Pairing {
        final String token;
        final String account;

        Pairing(String token, String account) {
            this.token = token;
            this.account = account;
        }
    }

    static Pairing login(Context ctx, String server, String email, String password) throws Exception {
        JSONObject body = new JSONObject();
        body.put("email", email);
        body.put("password", password);
        body.put("deviceName", android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL);
        body.put("platform", "android");

        HttpURLConnection c = open(server, "/api/observer/login");
        try {
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            write(c, body.toString());
            int code = c.getResponseCode();
            String text = read(code >= 400 ? c.getErrorStream() : c.getInputStream());
            JSONObject json = new JSONObject(text.isEmpty() ? "{}" : text);
            if (code != 200) {
                throw new Exception(json.optString("message", "HTTP " + code));
            }
            JSONObject merchant = json.optJSONObject("merchant");
            String name = merchant == null ? "" : merchant.optString("name", "");
            String upi = merchant == null ? "" : merchant.optString("upiId", "");
            return new Pairing(json.getString("token"), name + (upi.isEmpty() ? "" : " · " + upi));
        } finally {
            c.disconnect();
        }
    }

    static String postAlert(Context ctx, String text, String source) {
        Prefs p = new Prefs(ctx);
        if (!p.paired()) return "Not connected";
        HttpURLConnection c = null;
        try {
            c = open(p.server(), "/api/observer/sms");
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            c.setRequestProperty("X-Observer-Token", p.token());
            JSONObject body = new JSONObject();
            body.put("text", text);
            body.put("source", source);
            write(c, body.toString());

            int code = c.getResponseCode();
            String reply = read(code >= 400 ? c.getErrorStream() : c.getInputStream());
            String summary = "HTTP " + code + " " + clip(reply);
            // 422 test_alert still proves the server is reachable; it is a
            // deliberate refusal to settle an order from a connection test.
            if (code == 200 || (code == 422 && reply.contains("test_alert"))) p.noteSuccess(summary);
            else p.noteFailure(summary);
            return summary;
        } catch (Exception e) {
            String summary = e.getClass().getSimpleName() + ": " + e.getMessage();
            p.noteFailure(summary);
            return summary;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Fire-and-forget from a receiver: never blocks the SMS/notification thread. */
    static void submit(final Context ctx, final String text, final String source) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                postAlert(ctx, text, source);
            }
        }).start();
    }

    private static HttpURLConnection open(String server, String path) throws Exception {
        String base = server.trim().replaceAll("/+$", "");
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(12000);
        c.setReadTimeout(15000);
        c.setDoOutput(true);
        return c;
    }

    private static void write(HttpURLConnection c, String payload) throws Exception {
        byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
        try (OutputStream os = c.getOutputStream()) {
            os.write(bytes);
        }
    }

    private static String read(InputStream in) throws Exception {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        }
        return sb.toString();
    }

    private static String clip(String s) {
        return s.length() <= 180 ? s : s.substring(0, 180) + "…";
    }

    private Api() {}
}
