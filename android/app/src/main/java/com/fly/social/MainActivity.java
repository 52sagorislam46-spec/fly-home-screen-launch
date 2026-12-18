package com.fly.social;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import com.getcapacitor.BridgeActivity;
import com.google.android.gms.tasks.OnCompleteListener;
import com.google.android.gms.tasks.Task;
import com.google.firebase.messaging.FirebaseMessaging;

public class MainActivity extends BridgeActivity {

    private String fcmToken = "";

    public class FlyAndroidBridge {
        @JavascriptInterface
        public String getFcmToken() {
            if (fcmToken == null || fcmToken.isEmpty()) {
                try {
                    fcmToken = getSharedPreferences("fly_prefs", Context.MODE_PRIVATE).getString("fcm_token", "");
                } catch (Exception ignored) {}
            }
            return fcmToken != null ? fcmToken : "";
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Allow app to turn on screen and show over lock screen for incoming calls
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
            WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD |
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        );

        createNotificationChannels();
        setupNativeBridge();
        fetchFcmToken();
        configureOfflineCache();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge != null && bridge.getWebView() != null && bridge.getWebView().canGoBack()) {
                    bridge.getWebView().goBack();
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                NetworkInfo netInfo = cm.getActiveNetworkInfo();
                return netInfo != null && netInfo.isConnected();
            }
        } catch (Exception ignored) {}
        return false;
    }

    private void configureOfflineCache() {
        try {
            if (bridge != null && bridge.getWebView() != null) {
                WebSettings settings = bridge.getWebView().getSettings();
                settings.setDomStorageEnabled(true);
                settings.setDatabaseEnabled(true);
                
                // If offline, tell WebView to load from disk cache instead of throwing network error
                if (isNetworkAvailable()) {
                    settings.setCacheMode(WebSettings.LOAD_DEFAULT);
                } else {
                    settings.setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
                }
            }
        } catch (Exception ignored) {}
    }

    private void setupNativeBridge() {
        try {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().addJavascriptInterface(new FlyAndroidBridge(), "FlyAndroidBridge");
            }
        } catch (Exception ignored) {}
    }

    private void fetchFcmToken() {
        // 1. First check cached token in SharedPreferences
        try {
            String cached = getSharedPreferences("fly_prefs", Context.MODE_PRIVATE).getString("fcm_token", "");
            if (cached != null && !cached.isEmpty()) {
                fcmToken = cached;
                pushTokenToWebView(fcmToken);
            }
        } catch (Exception ignored) {}

        // 2. Fetch fresh token directly from Firebase Messaging
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(new OnCompleteListener<String>() {
                @Override
                public void onComplete(@NonNull Task<String> task) {
                    if (!task.isSuccessful() || task.getResult() == null) {
                        return;
                    }
                    String token = task.getResult();
                    if (token != null && !token.isEmpty()) {
                        fcmToken = token;
                        try {
                            getSharedPreferences("fly_prefs", Context.MODE_PRIVATE)
                                .edit()
                                .putString("fcm_token", token)
                                .apply();
                        } catch (Exception ignored) {}
                        pushTokenToWebView(fcmToken);
                    }
                }
            });
        } catch (Exception ignored) {}
    }

    private void pushTokenToWebView(final String token) {
        if (token == null || token.isEmpty()) return;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (bridge != null && bridge.getWebView() != null) {
                        String js = "window.__FLY_NATIVE_FCM_TOKEN__ = '" + token + "';" +
                                    "try { localStorage.setItem('fly.nativeFcmToken', '" + token + "'); } catch(e){}" +
                                    "window.dispatchEvent(new CustomEvent('fly-native-token', { detail: '" + token + "' }));";
                        bridge.getWebView().evaluateJavascript(js, null);
                    }
                } catch (Exception ignored) {}
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        configureOfflineCache();
        if (fcmToken != null && !fcmToken.isEmpty()) {
            pushTokenToWebView(fcmToken);
        } else {
            fetchFcmToken();
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                NotificationChannel callChannel = new NotificationChannel(
                    "calls",
                    "Calls",
                    NotificationManager.IMPORTANCE_HIGH
                );
                callChannel.setDescription("Incoming call notifications");
                callChannel.enableVibration(true);
                callChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                manager.createNotificationChannel(callChannel);

                NotificationChannel msgChannel = new NotificationChannel(
                    "messages",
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
