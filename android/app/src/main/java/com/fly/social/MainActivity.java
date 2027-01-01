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
import android.content.Intent;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.BufferedInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends BridgeActivity {

    private String fcmToken = "";
    private static MainActivity activeInstance = null;
    private String pendingCallAction = "";
    private String pendingCallId = "";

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

        @JavascriptInterface
        public boolean hasNativeUpdater() {
            return true;
        }

        @JavascriptInterface
        public void downloadAndInstallApk(final String url, final String fileName) {
            startApkUpdate(url, fileName);
        }

        @JavascriptInterface
        public void installLastApk() {
            File apk = new File(getCacheDir(), "fly-update.apk");
            if (apk.exists() && apk.length() > 0) {
                launchApkInstaller(apk);
            } else {
                emitUpdateEvent("error", 0, "আগের ডাউনলোড করা APK পাওয়া যায়নি।");
            }
        }
                @JavascriptInterface
        public String getAppVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
                @JavascriptInterface
        public String consumePendingCallAction() {
            if (pendingCallAction == null || pendingCallAction.isEmpty()) return "";
            String action = pendingCallAction;
            String cid = pendingCallId == null ? "" : pendingCallId;
            pendingCallAction = "";
            pendingCallId = "";
            return action + "|" + cid;
        }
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
        activeInstance = this;
        handleCallIntent(getIntent());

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
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleCallIntent(intent);
    }

    @Override
    public void onDestroy() {
        if (activeInstance == this) activeInstance = null;
        super.onDestroy();
    }

    public static boolean tryDispatchCallAction(String action, String callId) {
        MainActivity inst = activeInstance;
        if (inst == null || inst.bridge == null || inst.bridge.getWebView() == null) return false;
        inst.queueAndEmitCallAction(action, callId);
        return true;
    }

    private void handleCallIntent(Intent intent) {
        if (intent == null) return;
        int notifId = intent.getIntExtra(CallActionReceiver.EXTRA_NOTIFICATION_ID, -1);
        if (notifId != -1) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.cancel(notifId);
        }
        String rawAction = intent.getStringExtra("call_action");
        if (rawAction == null || rawAction.isEmpty()) return;
        String action = "accept".equalsIgnoreCase(rawAction) || "answer".equalsIgnoreCase(rawAction)
            ? "answer"
            : "decline".equalsIgnoreCase(rawAction) ? "decline" : "";
        if (action.isEmpty()) return;
        String callId = CallActionReceiver.extractCallId(intent);
        intent.removeExtra("call_action");
        queueAndEmitCallAction(action, callId);
    }

    private void queueAndEmitCallAction(final String action, final String callId) {
        final String safeAction = action == null ? "" : action;
        final String safeCallId = callId == null ? "" : callId.replace("'", "");
        pendingCallAction = safeAction;
        pendingCallId = safeCallId;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (bridge != null && bridge.getWebView() != null) {
                        String js = "window.dispatchEvent(new CustomEvent('fly-call-action', { detail: { action: '" + safeAction + "', callId: '" + safeCallId + "' } }));";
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
        private void emitUpdateEvent(final String status, final int percent, final String message) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (bridge != null && bridge.getWebView() != null) {
                        String safeMsg = message == null ? "" : message.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
                        String js = "window.dispatchEvent(new CustomEvent('fly-update-progress', { detail: { status: '" + status + "', percent: " + percent + ", message: '" + safeMsg + "' } }));";
                        bridge.getWebView().evaluateJavascript(js, null);
                    }
                } catch (Exception ignored) {}
            }
        });
    }

    private void startApkUpdate(final String startUrl, final String fileName) {
        if (startUrl == null || startUrl.trim().isEmpty()) {
            emitUpdateEvent("error", 0, "ডাউনলোড লিংক সঠিক নয়।");
            return;
        }
        emitUpdateEvent("downloading", 0, "ডাউনলোড শুরু হচ্ছে...");
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                InputStream in = null;
                FileOutputStream out = null;
                try {
                    String currentUrl = startUrl.trim();
                    int redirects = 0;
                    while (redirects < 6) {
                        conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "FlyAppUpdater/1.0");
                        int code = conn.getResponseCode();
                        if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP || code == HttpURLConnection.HTTP_SEE_OTHER || code == 307 || code == 308) {
                            String next = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (next == null || next.isEmpty()) break;
                            currentUrl = next;
                            redirects++;
                            continue;
                        }
                        break;
                    }
                    if (conn == null || conn.getResponseCode() >= 400) {
                        emitUpdateEvent("error", 0, "ডাউনলোড করা যায়নি। লিংকটি সরাসরি .apk কি না চেক করুন।");
                        return;
                    }
                    int total = conn.getContentLength();
                    in = new BufferedInputStream(conn.getInputStream());
                    File outFile = new File(getCacheDir(), "fly-update.apk");
                    if (outFile.exists()) outFile.delete();
                    out = new FileOutputStream(outFile);

                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int read;
                    int lastPercent = -1;
                    byte[] header = new byte[2];
                    int headerRead = 0;

                    while ((read = in.read(buffer)) != -1) {
                        if (headerRead < 2) {
                            for (int i = 0; i < read && headerRead < 2; i++) {
                                header[headerRead++] = buffer[i];
                            }
                        }
                        out.write(buffer, 0, read);
                        downloaded += read;
                        if (total > 0) {
                            int pct = (int) Math.min(100, (downloaded * 100L) / total);
                            if (pct != lastPercent) {
                                lastPercent = pct;
                                emitUpdateEvent("downloading", pct, "ডাউনলোড হচ্ছে " + pct + "%");
                            }
                        } else if (downloaded % (256 * 1024) < 16384) {
                            emitUpdateEvent("downloading", -1, "ডাউনলোড হচ্ছে...");
                        }
                    }
                    out.flush();
                    out.close();
                    out = null;

                    if (headerRead < 2 || header[0] != 0x50 || header[1] != 0x4B) {
                        outFile.delete();
                        emitUpdateEvent("error", 0, "এটি সঠিক APK ফাইল নয়। সরাসরি .apk লিংক দিন (Google Drive প্রিভিউ লিংক নয়)।");
                        return;
                    }
                    emitUpdateEvent("ready", 100, "ডাউনলোড সম্পন্ন! ইনস্টল স্ক্রিন খুলছে...");
                    launchApkInstaller(outFile);
                } catch (Exception e) {
                    emitUpdateEvent("error", 0, "ডাউনলোড ব্যর্থ হয়েছে। আবার চেষ্টা করুন।");
                } finally {
                    try { if (out != null) out.close(); } catch (Exception ignored) {}
                    try { if (in != null) in.close(); } catch (Exception ignored) {}
                    if (conn != null) conn.disconnect();
                }
            }
        }).start();
    }

    private void launchApkInstaller(final File apkFile) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                        Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                        permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(permIntent);
                        emitUpdateEvent("permission", 100, "প্রথমে 'Allow from this source' চালু করে ফিরে এসে নিচের 'ইনস্টল করুন' বাটনে চাপুন।");
                        return;
                    }
                    Uri apkUri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", apkFile);
                    Intent install = new Intent(Intent.ACTION_VIEW);
                    install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(install);
                    emitUpdateEvent("installing", 100, "ইনস্টল করতে ফোনের 'Update / Install' বাটনে চাপুন।");
                } catch (Exception e) {
                    emitUpdateEvent("error", 100, "ইনস্টল স্ক্রিন খোলা যায়নি।");
                }
            }
        });
    }

}
