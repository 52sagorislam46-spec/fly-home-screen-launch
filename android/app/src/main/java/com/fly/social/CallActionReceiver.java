package com.fly.social;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

public class CallActionReceiver extends BroadcastReceiver {
    public static final String ACTION_DECLINE_CALL = "com.fly.social.ACTION_DECLINE_CALL";
    public static final String EXTRA_NOTIFICATION_ID = "notification_id";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_DECLINE_CALL.equals(intent.getAction())) return;

        int notificationId = intent.getIntExtra(EXTRA_NOTIFICATION_ID, -1);
        if (notificationId != -1) {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.cancel(notificationId);
            }
        }

        String callId = extractCallId(intent);
        if (MainActivity.tryDispatchCallAction("decline", callId)) {
            return;
        }

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        launchIntent.putExtra("call_action", "decline");
        if (callId != null && !callId.isEmpty()) {
            launchIntent.putExtra("call_id", callId);
        }
        context.startActivity(launchIntent);
    }

    static String extractCallId(Intent intent) {
        if (intent == null) return "";
        String direct = intent.getStringExtra("call_id");
        if (direct != null && !direct.isEmpty()) return direct;

        String tag = intent.getStringExtra("tag");
        if (tag != null && tag.startsWith("call_")) {
            return tag.substring(5);
        }

        String link = intent.getStringExtra("link");
        if (link != null && !link.isEmpty()) {
            try {
                Uri uri = Uri.parse(link.startsWith("http") ? link : "https://fly.local" + link);
                String q = uri.getQueryParameter("call");
                if (q != null && !q.isEmpty()) return q;
            } catch (Exception ignored) {}
        }
        return "";
    }
}
