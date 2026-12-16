package com.youpi.observer;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/**
 * RupeeDesk Observer.
 *
 * Login pairs the phone with one merchant account; after that the app shows a
 * single home screen: a headline that says whether everything is set up, green
 * or red dots for each permission, and the last alert the server accepted.
 */
public class MainActivity extends Activity {
    private static final int INK = 0xFF0C1F18;
    private static final int CREAM = 0xFFF5F2E9;
    private static final int CARD = 0xFFFFFDFA;
    private static final int LINE = 0xFFE3DDCB;
    private static final int MUTED = 0xFF6C7568;
    private static final int GREEN = 0xFF0F7A45;
    private static final int RED = 0xFFC0392B;

    private Prefs prefs;
    private LinearLayout body;
    private EditText serverField;
    private EditText emailField;
    private EditText passwordField;
    private Button connectButton;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = new Prefs(this);
        setContentView(buildShell());
        render();
    }

    @Override
    protected void onResume() {
        super.onResume();
        render();
    }

    /* ------------------------------------------------------------------ */
    /* Screens                                                            */
    /* ------------------------------------------------------------------ */

    private View buildShell() {
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(18), dp(18), dp(18), dp(26));
        body.setBackgroundColor(CREAM);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(CREAM);
        scroll.setFillViewport(true);
        scroll.addView(body);
        return scroll;
    }

    private void render() {
        if (body == null) return;
        body.removeAllViews();
        if (prefs.paired()) buildHome();
        else buildLogin();
    }

    /* ------------------------------------------------------------------ */
    /* Login                                                              */
    /* ------------------------------------------------------------------ */

    private void buildLogin() {
        body.addView(header("Connect your phone", "One-time setup", "SETUP", false));
        body.addView(
                text(
                        "Sign in with the merchant account that receives the payments. This phone then confirms only that "
                                + "account's orders — never anyone else's.",
                        13f,
                        MUTED,
                        12,
                        16));

        LinearLayout form = card(CARD, LINE, 16);
        form.setPadding(dp(14), dp(14), dp(14), dp(16));

        form.addView(sectionLabel("SERVER"));
        serverField = input(InputType.TYPE_TEXT_VARIATION_URI, "https://youpi-pay.vercel.app");
        serverField.setText(prefs.server());
        form.addView(serverField);

        form.addView(sectionLabel("MERCHANT EMAIL"));
        emailField = input(InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS, "you@shop.com");
        form.addView(emailField);

        form.addView(sectionLabel("PASSWORD"));
        passwordField = input(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD, "Your RupeeDesk password");
        form.addView(passwordField);

        connectButton = button("Connect this phone", true);
        connectButton.setOnClickListener(
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        connect();
                    }
                });
        form.addView(connectButton, top(16));
        body.addView(form);

        body.addView(
                text(
                        "After pairing, every bank credit is matched to your open payments automatically. You never type a "
                                + "UTR on this phone.",
                        12f,
                        MUTED,
                        14,
                        0));
    }

    private void connect() {
        final String server = serverField.getText().toString().trim();
        final String email = emailField.getText().toString().trim();
        final String password = passwordField.getText().toString();
        if (server.isEmpty() || email.isEmpty() || password.isEmpty()) {
            toast("Fill server, email and password");
            return;
        }
        connectButton.setEnabled(false);
        connectButton.setText("Connecting…");
        new Thread(
                        new Runnable() {
                            @Override
                            public void run() {
                                try {
                                    final Api.Pairing pairing = Api.login(MainActivity.this, server, email, password);
                                    prefs.setServer(server);
                                    prefs.setToken(pairing.token);
                                    prefs.setAccount(pairing.account);
                                    runOnUiThread(
                                            new Runnable() {
                                                @Override
                                                public void run() {
                                                    toast("Connected");
                                                    render();
                                                }
                                            });
                                } catch (final Exception e) {
                                    runOnUiThread(
                                            new Runnable() {
                                                @Override
                                                public void run() {
                                                    connectButton.setEnabled(true);
                                                    connectButton.setText("Connect this phone");
                                                    toast("Could not connect: " + e.getMessage());
                                                }
                                            });
                                }
                            }
                        })
                .start();
    }

    /* ------------------------------------------------------------------ */
    /* Home                                                               */
    /* ------------------------------------------------------------------ */

    private void buildHome() {
        boolean sms = smsGranted();
        boolean notifications = notificationAccess();
        boolean allSet = sms && notifications;

        body.addView(header("RupeeDesk Observer", prefs.account(), allSet ? "LIVE" : "SETUP", allSet));

        // Dark hero: the one thing the merchant looks at every morning.
        LinearLayout hero = card(INK, INK, 20);
        hero.setPadding(dp(18), dp(17), dp(18), dp(16));

        LinearLayout badgeRow = new LinearLayout(this);
        badgeRow.setOrientation(LinearLayout.HORIZONTAL);
        badgeRow.setGravity(Gravity.CENTER_VERTICAL);
        badgeRow.addView(dot(allSet));
        badgeRow.addView(letters("AUTOMATIC VERIFICATION", 10.5f, allSet ? 0xFF9FD0B4 : 0xFFE8A79D));
        hero.addView(badgeRow);

        TextView headline = text(allSet ? "All set" : stepsLeft(sms, notifications), 28f, Color.WHITE, 10, 0);
        headline.setTypeface(Typeface.create(Typeface.SERIF, Typeface.NORMAL));
        hero.addView(headline);

        hero.addView(
                text(
                        allSet
                                ? "Payments to " + prefs.account() + " confirm themselves — usually within seconds."
                                : "Finish the red items below and this screen turns green.",
                        12.5f,
                        0xFFB9C7BD,
                        8,
                        0));

        View rule = new View(this);
        rule.setBackgroundColor(0xFF23372C);
        LinearLayout.LayoutParams ruleParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1));
        ruleParams.topMargin = dp(16);
        ruleParams.bottomMargin = dp(14);
        hero.addView(rule, ruleParams);

        LinearLayout metrics = new LinearLayout(this);
        metrics.setOrientation(LinearLayout.HORIZONTAL);
        metrics.addView(metric("ALERTS SENT", String.valueOf(prefs.sent())), weight(1f));
        metrics.addView(metric("CHANNEL", sms ? "SMS + push" : notifications ? "Notifications" : "—"), weight(1f));
        hero.addView(metrics);
        body.addView(hero, top(14));

        // Permissions.
        body.addView(sectionLabel("CONNECTION"));
        LinearLayout checks = card(CARD, LINE, 16);
        checks.setPadding(dp(14), dp(4), dp(14), dp(4));
        checks.addView(statusRow(true, "Account linked", prefs.account(), null, null));
        checks.addView(divider());
        checks.addView(
                statusRow(
                        sms,
                        "Bank SMS access",
                        sms ? "Reading credit alerts" : "Needed for bank SMS",
                        sms ? null : "Allow",
                        new Runnable() {
                            @Override
                            public void run() {
                                askSms();
                            }
                        }));
        checks.addView(divider());
        checks.addView(
                statusRow(
                        notifications,
                        "UPI notification access",
                        notifications ? "Reading app notifications" : "Catches GPay / PhonePe alerts",
                        notifications ? null : "Enable",
                        new Runnable() {
                            @Override
                            public void run() {
                                openNotificationSettings();
                            }
                        }));
        body.addView(checks, top(8));

        // Last alert.
        body.addView(sectionLabel("LAST ALERT"));
        LinearLayout last = card(CARD, LINE, 16);
        last.setPadding(dp(14), dp(13), dp(14), dp(14));
        String lastText = prefs.last();
        if (lastText == null || lastText.trim().isEmpty()) lastText = "No alerts yet — tap \"Send test alert\" below.";
        TextView payload = text(lastText, 11.5f, 0xFF3B463C, 0, 0);
        payload.setTypeface(Typeface.MONOSPACE);
        payload.setLineSpacing(dp(3), 1f);
        last.addView(payload);
        body.addView(last, top(8));

        // Actions.
        Button test = button("Send test alert", true);
        test.setOnClickListener(
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        test();
                    }
                });
        body.addView(test, top(18));

        Button refresh = button("Refresh status", false);
        refresh.setOnClickListener(
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        render();
                    }
                });
        body.addView(refresh, top(8));

        Button disconnect = button("Disconnect this phone", false);
        disconnect.setOnClickListener(
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        prefs.clearPairing();
                        render();
                        toast("Disconnected");
                    }
                });
        body.addView(disconnect, top(8));

        body.addView(
                text(
                        "Keep the app installed. Matching, receipts and webhooks all happen on the server.",
                        11.5f,
                        MUTED,
                        16,
                        0));
    }

    private String stepsLeft(boolean sms, boolean notifications) {
        int missing = (sms ? 1 : 0) + (notifications ? 1 : 0);
        if (missing == 2) return "Two steps left";
        return "One step left";
    }

    /* ------------------------------------------------------------------ */
    /* Building blocks                                                    */
    /* ------------------------------------------------------------------ */

    private View header(String title, String subtitle, String pill, boolean live) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout mark = new LinearLayout(this);
        mark.setGravity(Gravity.CENTER);
        mark.setBackground(rounded(INK, INK, 13));
        TextView y = letters("Y", 20f, Color.WHITE);
        y.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
        mark.addView(y);
        LinearLayout.LayoutParams markParams = new LinearLayout.LayoutParams(dp(44), dp(44));
        markParams.rightMargin = dp(12);
        row.addView(mark, markParams);

        LinearLayout stack = new LinearLayout(this);
        stack.setOrientation(LinearLayout.VERTICAL);
        TextView t = text(title, 18f, INK, 0, 0);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        stack.addView(t);
        TextView s = text(subtitle, 12f, MUTED, 2, 0);
        s.setMaxLines(1);
        stack.addView(s);
        row.addView(stack, weight(1f));

        LinearLayout pillBox = new LinearLayout(this);
        pillBox.setGravity(Gravity.CENTER);
        pillBox.setBackground(rounded(live ? 0xFFE4F1E8 : 0xFFFBECE7, live ? 0xFFBBD8C2 : 0xFFE8C6BF, 30));
        pillBox.setPadding(dp(10), dp(5), dp(10), dp(5));
        TextView pillText = letters(pill, 9.5f, live ? 0xFF0B5C34 : 0xFF9B3A2C);
        pillBox.addView(pillText);
        row.addView(pillBox);
        return row;
    }

    private LinearLayout statusRow(
            boolean ok, String title, String subtitle, String action, final Runnable onAction) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(0, dp(12), 0, dp(12));
        row.addView(dot(ok));

        LinearLayout stack = new LinearLayout(this);
        stack.setOrientation(LinearLayout.VERTICAL);
        TextView t = text(title, 14f, INK, 0, 0);
        t.setMaxLines(1);
        stack.addView(t);
        TextView s = text(subtitle, 11.5f, ok ? MUTED : 0xFF9B3A2C, 2, 0);
        s.setMaxLines(1);
        stack.addView(s);
        row.addView(stack, weight(1f));

        if (action != null) {
            Button b = new Button(this);
            b.setText(action);
            b.setAllCaps(false);
            b.setTextSize(12f);
            b.setPadding(dp(14), 0, dp(14), 0);
            b.setMinWidth(0);
            b.setMinimumWidth(0);
            b.setBackground(rounded(INK, INK, 30));
            b.setTextColor(Color.WHITE);
            b.setOnClickListener(
                    new View.OnClickListener() {
                        @Override
                        public void onClick(View v) {
                            onAction.run();
                        }
                    });
            row.addView(b);
        } else {
            row.addView(letters("READY", 9.5f, GREEN));
        }
        return row;
    }

    private LinearLayout metric(String label, String value) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.addView(letters(label, 9.5f, 0xFF8FA396));
        TextView v = text(value, 13.5f, Color.WHITE, 4, 0);
        v.setMaxLines(1);
        box.addView(v);
        return box;
    }

    private View divider() {
        View rule = new View(this);
        rule.setBackgroundColor(LINE);
        rule.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));
        return rule;
    }

    private TextView sectionLabel(String value) {
        TextView t = letters(value, 10f, MUTED);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(18);
        p.bottomMargin = dp(8);
        t.setLayoutParams(p);
        return t;
    }

    private TextView letters(String value, float size, int color) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setLetterSpacing(0.14f);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private TextView dot(boolean ok) {
        TextView v = new TextView(this);
        v.setText("●");
        v.setTextSize(11f);
        v.setTextColor(ok ? GREEN : RED);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        p.rightMargin = dp(10);
        v.setLayoutParams(p);
        return v;
    }

    private LinearLayout card(int fill, int stroke, int radius) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackground(rounded(fill, stroke, radius));
        return box;
    }

    private GradientDrawable rounded(int fill, int stroke, int radius) {
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(radius));
        g.setColor(fill);
        g.setStroke(dp(1), stroke);
        return g;
    }

    private TextView text(String value, float size, int color, int topMargin, int bottomMargin) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setLineSpacing(dp(2), 1f);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(topMargin);
        p.bottomMargin = dp(bottomMargin);
        t.setLayoutParams(p);
        return t;
    }

    private EditText input(int inputType, String hint) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setTextSize(15);
        e.setSingleLine(true);
        e.setInputType(inputType);
        e.setBackground(rounded(0xFFF7F4EC, LINE, 10));
        e.setPadding(dp(12), dp(11), dp(12), dp(11));
        e.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        return e;
    }

    private Button button(String label, boolean primary) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(14.5f);
        b.setPadding(dp(16), dp(12), dp(16), dp(12));
        if (primary) {
            b.setBackground(rounded(INK, INK, 14));
            b.setTextColor(Color.WHITE);
        } else {
            b.setBackground(rounded(CARD, LINE, 14));
            b.setTextColor(INK);
        }
        b.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        return b;
    }

    private LinearLayout.LayoutParams top(int value) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(value);
        return p;
    }

    private LinearLayout.LayoutParams weight(float value) {
        return new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, value);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    /* ------------------------------------------------------------------ */
    /* Permissions / actions                                              */
    /* ------------------------------------------------------------------ */

    private boolean smsGranted() {
        return Build.VERSION.SDK_INT < 23
                || checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean notificationAccess() {
        String flat = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return flat != null && flat.contains(getPackageName());
    }

    private void askSms() {
        if (!smsGranted()) {
            requestPermissions(new String[] {Manifest.permission.RECEIVE_SMS}, 101);
        } else {
            toast("SMS access already granted");
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 101) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            toast(granted ? "SMS access granted" : "SMS access denied — notifications only");
            render();
        }
    }

    private void openNotificationSettings() {
        try {
            startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
        } catch (Exception e) {
            toast("Open Settings → Notifications → Device & app notifications");
        }
    }

    private void test() {
        final String sample = "RupeeDesk Observer test: Rs.1.00 credited to A/c XX0000. UTR 000000000000.";
        new Thread(
                        new Runnable() {
                            @Override
                            public void run() {
                                final String result = Api.postAlert(MainActivity.this, sample, "test");
                                runOnUiThread(
                                        new Runnable() {
                                            @Override
                                            public void run() {
                                                render();
                                                toast(result.contains("HTTP 200") || result.contains("test_alert")
                                                        ? "Server reachable — test ignored, no payment marked"
                                                        : result);
                                            }
                                        });
                            }
                        })
                .start();
    }
}
