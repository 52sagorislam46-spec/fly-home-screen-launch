package com.fly.social;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class FlyFirebaseMessagingService extends FirebaseMessagingService {

    private static final String CHANNEL_CALLS = "calls";
    private static final String CHANNEL_MESSAGES = "messages";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        if (token != null && !token.isEmpty()) {
            try {
                getSharedPreferences("fly_prefs", Context.MODE_PRIVATE)
                    .edit()
                    .putString("fcm_token", token)
                    .apply();
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);

        Map<String, String> data = remoteMessage.getData();
        String title = null;
        String body = null;

        if (data != null && !data.isEmpty()) {
            title = data.get("title");
            body = data.get("body");
        }

        if (remoteMessage.getNotification() != null) {
            if (title == null || title.isEmpty()) {
                title = remoteMessage.getNotification().getTitle();
            }
            if (body == null || body.isEmpty()) {
                body = remoteMessage.getNotification().getBody();
            }
        }

        if (title == null || title.isEmpty()) {
            title = "Fly";
        }
        if (body == null || body.isEmpty()) {
            body = "You have a new update";
        }

        boolean isCall = title.toLowerCase().contains("call") ||
            (data != null && "call".equalsIgnoreCase(data.get("tag")));

        showNotification(title, body, isCall, data);
    }

    private void showNotification(String title, String body, boolean isCall, Map<String, String> data) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        createNotificationChannels(manager);

        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (data != null) {
            for (Map.Entry<String, String> entry : data.entrySet()) {
                intent.putExtra(entry.getKey(), entry.getValue());
            }
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }

        int notificationId = (int) System.currentTimeMillis();
        PendingIntent pendingIntent = PendingIntent.getActivity(this, notificationId, intent, flags);

        Uri defaultSound = RingtoneManager.getDefaultUri(
            isCall ? RingtoneManager.TYPE_RINGTONE : RingtoneManager.TYPE_NOTIFICATION
        );
        if (defaultSound == null) {
            defaultSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }

        String channelId = isCall ? CHANNEL_CALLS : CHANNEL_MESSAGES;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(!isCall)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setContentIntent(pendingIntent)
            .setSound(defaultSound)
            .setVibrate(new long[]{0, 500, 250, 500});

        if (isCall) {
            builder.setCategory(NotificationCompat.CATEGORY_CALL)
                   .setOngoing(true)
                   .setFullScreenIntent(pendingIntent, true);
        }

        manager.notify(notificationId, builder.build());
    }

    private void createNotificationChannels(NotificationManager manager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel callChannel = manager.getNotificationChannel(CHANNEL_CALLS);
            if (callChannel == null) {
                callChannel = new NotificationChannel(
                    CHANNEL_CALLS,
                    "Calls",
                    NotificationManager.IMPORTANCE_HIGH
                );
                callChannel.setDescription("Incoming call notifications");
                callChannel.enableVibration(true);
                callChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .build();
                callChannel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), audioAttributes);
                manager.createNotificationChannel(callChannel);
            }

            NotificationChannel msgChannel = manager.getNotificationChannel(CHANNEL_MESSAGES);
            if (msgChannel == null) {
                msgChannel = new NotificationChannel(
                    CHANNEL_MESSAGES,
                    "Messages",
                    NotificationManager.IMPORTANCE_HIGH
                );
                msgChannel.setDescription("Chat and post notifications");
                msgChannel.enableVibration(true);
                msgChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                manager.createNotificationChannel(msgChannel);
            }
        }
    }
}
