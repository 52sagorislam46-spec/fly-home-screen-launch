package com.fly.social;

import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentValues;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.WindowManager;
import android.view.View;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebSettings;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import com.getcapacitor.BridgeActivity;
import com.google.android.gms.tasks.OnCompleteListener;
import com.google.android.gms.tasks.Task;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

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

        @JavascriptInterface
        public void downloadFile(final String url, final String fileName, final String mimeType) {
            startNativeDownload(url, fileName, mimeType);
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

    public void startNativeDownload(final String url, final String fileName, final String mimeType) {
        if (url == null || url.trim().isEmpty()) return;

        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (url.startsWith("data:")) {
                        saveBase64ToDownloads(url, fileName, mimeType);
                        return;
                    }

                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    if (mimeType != null && !mimeType.isEmpty()) {
                        request.setMimeType(mimeType);
                    }
                    String finalName = (fileName != null && !fileName.isEmpty()) ? fileName : "fly-download-" + System.currentTimeMillis();
                    request.setTitle(finalName);
                    request.setDescription("Fly ডাউনলোডার");
                    request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, finalName);

                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(request);
                        Toast.makeText(MainActivity.this, "ডাউনলোড শুরু হয়েছে...", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "ডাউনলোড ব্যর্থ: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    private void saveBase64ToDownloads(String dataUrl, String fileName, String mimeType) {
        try {
            int comma = dataUrl.indexOf(",");
            if (comma == -1) return;
            byte[] bytes = android.util.Base64.decode(dataUrl.substring(comma + 1), android.util.Base64.DEFAULT);
            String finalName = (fileName != null && !fileName.isEmpty()) ? fileName : "fly-" + System.currentTimeMillis() + ".jpg";
            String finalMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "image/jpeg";

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, finalName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, finalMime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os != null) os.write(bytes);
                    }
                }
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File file = new File(dir, finalName);
                try (FileOutputStream fos = new FileOutputStream(file)) {
                    fos.write(bytes);
                }
            }
            Toast.makeText(MainActivity.this, finalName + " সেভ হয়েছে", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(MainActivity.this, "সেভ ব্যর্থ: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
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
                bridge.getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
                bridge.getWebView().setVerticalScrollBarEnabled(false);
                bridge.getWebView().setHorizontalScrollBarEnabled(false);
                bridge.getWebView().setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);
                bridge.getWebView().addJavascriptInterface(new FlyAndroidBridge(), "FlyAndroidBridge");
                bridge.getWebView().setDownloadListener(new DownloadListener() {
                    @Override
                    public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                        String guessedName = URLUtil.guessFileName(url, contentDisposition, mimetype);
                        startNativeDownload(url, guessedName, mimetype);
                    }
                });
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
