package com.youpi.observer;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Catches UPI/bank app notifications (some banks never send an SMS for UPI
 * credits). Only credit-looking text leaves the phone.
 */
public class NotificationObserver extends NotificationListenerService {
    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        if (getPackageName().equals(sbn.getPackageName())) return;

        Prefs prefs = new Prefs(this);
        if (!prefs.paired()) return;

        Notification n = sbn.getNotification();
        if (n == null) return;
        Bundle extras = n.extras;
        if (extras == null) return;

        String text = join(
                value(extras, Notification.EXTRA_TITLE),
                value(extras, Notification.EXTRA_TEXT),
                value(extras, Notification.EXTRA_BIG_TEXT),
                value(extras, Notification.EXTRA_SUB_TEXT));
        if (!AlertFilter.isPayment(text)) return;

        Api.submit(this, text, "notification");
    }

    private static String value(Bundle extras, String key) {
        CharSequence cs = extras.getCharSequence(key);
        return cs == null ? "" : cs.toString();
    }

    private static String join(String... parts) {
        StringBuilder sb = new StringBuilder();
        for (String part : parts) {
            if (part == null || part.trim().isEmpty()) continue;
            if (sb.length() > 0) sb.append(" | ");
            sb.append(part.trim());
        }
        return sb.toString();
    }
}
