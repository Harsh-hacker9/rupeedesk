package com.youpi.observer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.telephony.SmsMessage;

/** Reads bank SMS as they arrive and forwards credit alerts. */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Prefs prefs = new Prefs(context);
        if (!prefs.paired()) return;

        SmsMessage[] messages;
        try {
            messages = android.provider.Telephony.Sms.Intents.getMessagesFromIntent(intent);
        } catch (Throwable ignored) {
            return;
        }
        if (messages == null || messages.length == 0) return;

        StringBuilder body = new StringBuilder();
        for (SmsMessage m : messages) {
            if (m != null && m.getMessageBody() != null) body.append(m.getMessageBody()).append(' ');
        }
        String text = body.toString().trim();
        if (!AlertFilter.isPayment(text)) return;

        Api.submit(context, text, "sms");
    }
}
